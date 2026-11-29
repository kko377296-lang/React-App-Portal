import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Countdown from 'react-countdown';
import api from '../../services/api';
import { getMediaUrl, formatScheduleDateTime } from '../../utils/helpers';

const isQuestionAnswered = (question, response) => {
  if (question.questionType === 'text') {
    return Boolean(String(response || '').trim());
  }

  return response !== null && response !== -1;
};

const buildExamSections = (exam, questions) => {
  const configuredSections = exam?.sections?.length
    ? exam.sections
    : [{ _id: 'main', title: 'Main Section', description: '', duration: exam?.duration || 1 }];

  return configuredSections.map((section, index) => {
    const sectionQuestions = questions.filter((question) => (
      String(question.sectionId || 'main') === String(section._id || 'main') ||
      (!question.sectionId && (section._id === 'main' || index === 0))
    ));

    return {
      ...section,
      questions: sectionQuestions
    };
  }).filter((section) => section.questions.length > 0);
};

const getExamAvailabilityStatus = (exam, currentTime) => {
  const scheduledStart = exam?.scheduledStart ? new Date(exam.scheduledStart) : null;
  const scheduledEnd = exam?.scheduledEnd ? new Date(exam.scheduledEnd) : null;

  if (!exam?.isActive) {
    return {
      code: 'inactive',
      message: 'This exam is currently inactive.'
    };
  }

  if (scheduledStart && currentTime < scheduledStart) {
    return {
      code: 'scheduled',
      message: `This exam will go live at ${formatScheduleDateTime(exam.scheduledStart)}.`
    };
  }

  if (scheduledEnd && currentTime > scheduledEnd) {
    return {
      code: 'ended',
      message: `This exam closed at ${formatScheduleDateTime(exam.scheduledEnd)}.`
    };
  }

  return {
    code: 'live',
    message: scheduledEnd
      ? `This exam is live until ${formatScheduleDateTime(exam.scheduledEnd)}.`
      : 'This exam is live now.'
  };
};

const MAX_PROCTOR_WARNINGS = 3;
const FACE_COUNT_CHECK_INTERVAL_MS = 1000;
const FACE_MATCH_CHECK_INTERVAL_MS = 4000;
const FACE_MATCH_MIN_SIMILARITY = 0.58;
const MAX_FACE_MISMATCH_STRIKES = 2;
const FRAME_SAMPLE_SIZE = 24;

const captureVideoFrameSignature = (video, sampleSize = FRAME_SAMPLE_SIZE) => {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (!context) return null;

  context.drawImage(video, 0, 0, sampleSize, sampleSize);
  const imageData = context.getImageData(0, 0, sampleSize, sampleSize).data;
  const luminance = [];

  for (let index = 0; index < imageData.length; index += 4) {
    luminance.push((imageData[index] * 0.299) + (imageData[index + 1] * 0.587) + (imageData[index + 2] * 0.114));
  }

  return {
    luminance,
    photo: canvas.toDataURL('image/jpeg', 0.78)
  };
};

const getFrameSimilarity = (firstSignature, secondSignature) => {
  if (!firstSignature?.luminance || !secondSignature?.luminance) return 0;

  const first = firstSignature.luminance;
  const second = secondSignature.luminance;
  const length = Math.min(first.length, second.length);

  if (!length) return 0;

  let totalDifference = 0;

  for (let index = 0; index < length; index += 1) {
    totalDifference += Math.abs(first[index] - second[index]);
  }

  return Math.max(0, 1 - (totalDifference / (length * 255)));
};

const TakeExam = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const examContainerRef = useRef(null);
  const proctorVideoRef = useRef(null);
  const proctorStreamRef = useRef(null);
  const warningCountRef = useRef(0);
  const blockedRef = useRef(false);
  const lastViolationAtRef = useRef(0);
  const baselineSignatureRef = useRef(null);
  const mismatchStrikeRef = useRef(0);

  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [responses, setResponses] = useState({});
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [currentSection, setCurrentSection] = useState(0);
  const [sectionStartedAt, setSectionStartedAt] = useState(Date.now());
  const [completedSections, setCompletedSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [timeStarted, setTimeStarted] = useState(Date.now());
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [countdownTarget, setCountdownTarget] = useState(null);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);
  const [examStarted, setExamStarted] = useState(false);
  const [proctorStatus, setProctorStatus] = useState('Waiting for secure start');
  const [proctorWarnings, setProctorWarnings] = useState(0);
  const [proctorMessage, setProctorMessage] = useState('');
  const [proctorBlocked, setProctorBlocked] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [verificationPhoto, setVerificationPhoto] = useState('');
  const [verificationInProgress, setVerificationInProgress] = useState(false);
  const examSections = buildExamSections(exam, questions);
  const currentSectionData = examSections[currentSection] || examSections[0];
  const currentSectionQuestions = currentSectionData?.questions || [];
  const currentQ = currentSectionQuestions[currentQuestion];
  const answeredCount = questions.filter((question) => isQuestionAnswered(question, responses[question._id])).length;
  const availability = getExamAvailabilityStatus(exam, currentTime);
  const sectionDurationSeconds = Number(currentSectionData?.duration || exam?.duration || 1) * 60;
  const sectionTarget = sectionStartedAt + (sectionDurationSeconds * 1000);
  const totalSectionSeconds = examSections.reduce((sum, section) => sum + (Number(section.duration || 0) * 60), 0);
  const allSectionTimeComplete = completedSections.length >= examSections.length || Math.floor((Date.now() - timeStarted) / 1000) >= totalSectionSeconds;

  useEffect(() => {
    const intervalId = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    fetchExamData();
  }, [id]);

  useEffect(() => {
    const availability = getExamAvailabilityStatus(exam, currentTime);

    if (!loading && exam && availability.code === 'live' && !questionsLoaded) {
      fetchQuestions(exam);
    }
  }, [currentTime, exam, loading, questionsLoaded]);

  const fetchQuestions = async (examData) => {
    try {
      const questionsRes = await api.get(`/exams/${id}/questions`);
      setQuestions(questionsRes.data);

      const initialResponses = {};
      questionsRes.data.forEach((question) => {
        initialResponses[question._id] = question.questionType === 'text' ? '' : null;
      });
      setResponses(initialResponses);
      setCurrentSection(0);
      setCurrentQuestion(0);
      setSectionStartedAt(Date.now());
      setCompletedSections([]);
    } finally {
      setQuestionsLoaded(true);
    }
  };

  const fetchExamData = async () => {
    try {
      const examRes = await api.get(`/exams/${id}`);
      setExam(examRes.data);
      setQuestions([]);
      setResponses({});
      setQuestionsLoaded(false);

      const availability = getExamAvailabilityStatus(examRes.data, new Date());

      if (availability.code !== 'live') {
        setCountdownTarget(null);
        return;
      }

      await fetchQuestions(examRes.data);
      setExamStarted(false);
    } catch (err) {
      console.error('Error fetching exam data:', err);
      const errorMessage = err.response?.data?.message || 'Error loading exam. Please try again.';
      alert(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const stopProctorStream = useCallback(() => {
    if (proctorStreamRef.current) {
      proctorStreamRef.current.getTracks().forEach((track) => track.stop());
      proctorStreamRef.current = null;
    }

    setCameraReady(false);
  }, []);

  const attachProctorVideo = useCallback((videoElement) => {
    proctorVideoRef.current = videoElement;

    if (videoElement && proctorStreamRef.current) {
      videoElement.srcObject = proctorStreamRef.current;
      videoElement.play().catch((error) => {
        console.warn('Live proctor video playback failed:', error);
      });
    }
  }, []);

  const startProctorCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access is not supported in this browser.');
    }

    if (proctorStreamRef.current) {
      setCameraReady(true);
      return proctorStreamRef.current;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });

    proctorStreamRef.current = stream;

    if (proctorVideoRef.current) {
      proctorVideoRef.current.srcObject = stream;
      await proctorVideoRef.current.play();
    }

    setCameraReady(true);
    setProctorStatus('Camera ready for verification');
    setProctorMessage('Center your face in the frame and capture the verification photo.');
    return stream;
  }, []);

  const waitForVideoFrame = async () => {
    const video = proctorVideoRef.current;

    if (!video) {
      throw new Error('Camera preview is not ready yet.');
    }

    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      return video;
    }

    await new Promise((resolve, reject) => {
      const timeoutId = window.setTimeout(() => reject(new Error('Camera preview did not start in time.')), 5000);

      video.onloadeddata = () => {
        window.clearTimeout(timeoutId);
        resolve();
      };
    });

    return video;
  };

  const verifySingleStudentFace = async (video) => {
    if (!window.FaceDetector) {
      // FaceDetector is not available in every browser. Camera verification
      // can still continue using the live-frame identity check below.
      return;
    }

    const faceDetector = new window.FaceDetector({ fastMode: true });
    const faces = await faceDetector.detect(video);

    if (faces.length === 0) {
      throw new Error('No face detected. Keep your face clearly visible before starting.');
    }

    if (faces.length > 1) {
      throw new Error('More than one face detected. Only the student should be visible.');
    }
  };

  const captureVerificationPhoto = async () => {
    setVerificationInProgress(true);

    try {
      await startProctorCamera();
      const video = await waitForVideoFrame();
      await verifySingleStudentFace(video);

      const signature = captureVideoFrameSignature(video);

      if (!signature) {
        throw new Error('Could not capture a verification photo. Please try again.');
      }

      baselineSignatureRef.current = signature;
      mismatchStrikeRef.current = 0;
      setVerificationPhoto(signature.photo);
      setProctorStatus('Verification photo captured');
      setProctorMessage('Face verification is ready. Start the secure exam when you are ready.');
    } catch (error) {
      console.error('Verification photo failed:', error);
      setProctorStatus('Verification needed');
      setProctorMessage(error.message || 'Capture a clear verification photo before starting.');
    } finally {
      setVerificationInProgress(false);
    }
  };

  const handleEnableCamera = async () => {
    try {
      await startProctorCamera();
    } catch (error) {
      console.error('Camera start failed:', error);
      setProctorStatus('Camera blocked');
      setProctorMessage(error.message || 'Allow camera permission to continue.');
    }
  };

  const handleOptionSelect = (questionId, optionIndex) => {
    if (proctorBlocked) return;

    setResponses((prev) => ({
      ...prev,
      [questionId]: optionIndex
    }));
  };

  const handleTextAnswerChange = (questionId, value, limit) => {
    if (proctorBlocked) return;

    setResponses((prev) => ({
      ...prev,
      [questionId]: value.slice(0, limit)
    }));
  };

  const handleNextQuestion = () => {
    if (proctorBlocked) return;

    const sectionQuestions = currentSectionData?.questions || [];

    if (currentQuestion < sectionQuestions.length - 1) {
      setCurrentQuestion(currentQuestion + 1);
    }
  };

  const handlePrevQuestion = () => {
    if (proctorBlocked) return;

    if (currentQuestion > 0) {
      setCurrentQuestion(currentQuestion - 1);
    }
  };

  const handleSubmit = useCallback(async (skipConfirm = false, submitOptions = {}) => {
    if (submitting) return;

    if (!allSectionTimeComplete && !skipConfirm && !submitOptions.forceSubmit) {
      alert('You can submit only after all section timers are complete.');
      return;
    }

    if (skipConfirm || window.confirm('Are you sure you want to submit your exam? You cannot change your answers after submission.')) {
      setSubmitting(true);

      try {
        const timeTaken = Math.max(1, Math.floor((Date.now() - timeStarted) / 1000));

        const submissionData = {
          responses: questions.map((question) => ({
            questionId: question._id,
            selectedOption: question.questionType === 'text'
              ? -1
              : (responses[question._id] !== null ? responses[question._id] : -1),
            textAnswer: question.questionType === 'text' ? String(responses[question._id] || '') : ''
          })),
          timeTaken,
          forceSubmit: Boolean(submitOptions.forceSubmit),
          proctoringViolationReason: submitOptions.proctoringViolationReason || ''
        };

        const response = await api.post(`/exams/${id}/submit`, submissionData);

        stopProctorStream();
        alert(submitOptions.forceSubmit
          ? 'Exam was blocked and submitted because of a proctoring violation.'
          : 'Exam submitted successfully. Your result is pending and will appear after it is declared.');

        navigate(`/student/result/${response.data._id}`);
      } catch (error) {
        console.error('Error submitting exam:', error);
        const errorMessage = error.response?.data?.message || 'Failed to submit exam. Please try again.';
        alert(`Submission Error: ${errorMessage}`);
        setSubmitting(false);
      }
    }
  }, [allSectionTimeComplete, id, navigate, questions, responses, stopProctorStream, submitting, timeStarted]);

  const recordProctorViolation = useCallback((reason) => {
    if (!examStarted || blockedRef.current || submitting) return;

    const now = Date.now();
    if (now - lastViolationAtRef.current < 2500) return;
    lastViolationAtRef.current = now;

    const nextWarningCount = warningCountRef.current + 1;
    warningCountRef.current = nextWarningCount;
    setProctorWarnings(nextWarningCount);
    setProctorMessage(`${reason} Warning ${nextWarningCount}/${MAX_PROCTOR_WARNINGS}.`);

    if (nextWarningCount >= MAX_PROCTOR_WARNINGS) {
      blockedRef.current = true;
      setProctorBlocked(true);
      setProctorStatus('Test blocked');
      handleSubmit(true, {
        forceSubmit: true,
        proctoringViolationReason: reason
      });
      return;
    }

    alert(`${reason}\nWarning ${nextWarningCount}/${MAX_PROCTOR_WARNINGS}. After 3 warnings the test will be blocked.`);
  }, [examStarted, handleSubmit, submitting]);

  const terminateForIdentityMismatch = useCallback((reason) => {
    if (!examStarted || blockedRef.current || submitting) return;

    blockedRef.current = true;
    setProctorBlocked(true);
    setProctorStatus('Identity verification failed');
    setProctorMessage(reason);
    handleSubmit(true, {
      forceSubmit: true,
      proctoringViolationReason: reason
    });
  }, [examStarted, handleSubmit, submitting]);

  const startSecureExam = async () => {
    try {
      if (!baselineSignatureRef.current) {
        throw new Error('Capture the verification photo before starting the test.');
      }

      await startProctorCamera();
      const video = await waitForVideoFrame();
      await verifySingleStudentFace(video);

      const fullscreenTarget = examContainerRef.current || document.documentElement;
      if (!document.fullscreenElement && fullscreenTarget.requestFullscreen) {
        await fullscreenTarget.requestFullscreen();
      }

      const startedAt = Date.now();
      const defaultEndTime = startedAt + (Number(exam.duration || 0) * 60 * 1000);
      const scheduledEndTime = exam.scheduledEnd ? new Date(exam.scheduledEnd).getTime() : null;

      setTimeStarted(startedAt);
      setSectionStartedAt(startedAt);
      setCountdownTarget(scheduledEndTime ? Math.min(defaultEndTime, scheduledEndTime) : defaultEndTime);
      setProctorStatus('Live monitoring active');
      setProctorMessage(window.FaceDetector
        ? 'Camera, identity check, face count, fullscreen, and tab lock are active. The exam is blocked immediately if no face or another face is detected.'
        : 'Camera identity check, fullscreen, and tab lock are active. For strict no-face and multiple-face detection, use Chrome or Edge with FaceDetector support.');
      setExamStarted(true);
    } catch (error) {
      console.error('Secure exam start failed:', error);
      setProctorStatus('Secure start blocked');
      setProctorMessage(error.message || 'Allow camera and fullscreen permissions to start the test.');
    }
  };

  useEffect(() => () => {
    stopProctorStream();
  }, [stopProctorStream]);

  useEffect(() => {
    if (!examStarted || proctorBlocked) return undefined;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        recordProctorViolation('Page switch detected. Stay on the exam screen.');
      }
    };

    const handleWindowBlur = () => {
      recordProctorViolation('Window focus lost. Do not switch apps or tabs.');
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        recordProctorViolation('Fullscreen was exited. Keep the test in fullscreen mode.');
      }
    };

    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [examStarted, proctorBlocked, recordProctorViolation]);

  useEffect(() => {
    if (!examStarted || proctorBlocked) return undefined;

    // The browser FaceDetector API is optional. Browsers without it still use
    // the camera identity-frame monitor, but cannot count faces reliably.
    if (!window.FaceDetector) return undefined;

    const faceDetector = new window.FaceDetector({ fastMode: true });
    let detectionInProgress = false;

    const intervalId = setInterval(async () => {
      const video = proctorVideoRef.current;

      if (detectionInProgress) return;

      if (!video || video.readyState < 2) {
        terminateForIdentityMismatch('Camera monitoring is unavailable. The exam has been blocked.');
        return;
      }

      detectionInProgress = true;

      try {
        const faces = await faceDetector.detect(video);

        if (faces.length === 0) {
          terminateForIdentityMismatch('No face was detected in the camera. The exam has been blocked.');
        } else if (faces.length > 1) {
          terminateForIdentityMismatch('More than one face was detected in the camera. The exam has been blocked.');
        }
      } catch (error) {
        console.warn('Face detection failed:', error);
      } finally {
        detectionInProgress = false;
      }
    }, FACE_COUNT_CHECK_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [examStarted, proctorBlocked, terminateForIdentityMismatch]);

  useEffect(() => {
    if (!examStarted || proctorBlocked || !baselineSignatureRef.current) return undefined;

    const intervalId = setInterval(() => {
      const video = proctorVideoRef.current;
      const liveSignature = captureVideoFrameSignature(video);

      if (!liveSignature) {
        recordProctorViolation('Camera frame is not available. Keep the camera active.');
        return;
      }

      const similarity = getFrameSimilarity(baselineSignatureRef.current, liveSignature);

      if (similarity < FACE_MATCH_MIN_SIMILARITY) {
        mismatchStrikeRef.current += 1;
        setProctorStatus('Identity check warning');
        setProctorMessage(`Face does not match the verification photo. Check ${mismatchStrikeRef.current}/${MAX_FACE_MISMATCH_STRIKES}.`);

        if (mismatchStrikeRef.current >= MAX_FACE_MISMATCH_STRIKES) {
          terminateForIdentityMismatch('Identity mismatch detected. The live camera no longer matches the verification photo.');
        }

        return;
      }

      mismatchStrikeRef.current = 0;
      setProctorStatus('Live monitoring active');
      setProctorMessage('Camera identity check is active.');
    }, FACE_MATCH_CHECK_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [examStarted, proctorBlocked, recordProctorViolation, terminateForIdentityMismatch]);

  const handleTimeUp = () => {
    handleSubmit(true);
  };

  const handleSectionComplete = () => {
    if (proctorBlocked) return;

    setCompletedSections((current) => Array.from(new Set([...current, currentSection])));

    if (currentSection < examSections.length - 1) {
      alert('Section time is complete. Moving to the next section.');
      setCurrentSection((sectionIndex) => sectionIndex + 1);
      setCurrentQuestion(0);
      setSectionStartedAt(Date.now());
      return;
    }

    alert('All section timers are complete. Submitting your exam automatically...');
    handleSubmit(true);
  };

  const countdownRenderer = ({ hours, minutes, seconds, completed }) => {
    if (completed) {
      return <span style={{ color: '#dc3545', fontWeight: 'bold' }}>Time&apos;s up! Submitting...</span>;
    }

    return (
      <span
        style={{
          color: minutes < 5 ? '#dc3545' : minutes < 10 ? '#ffc107' : '#28a745',
          fontWeight: 'bold',
          fontSize: '1.2rem'
        }}
      >
        {hours}:{minutes.toString().padStart(2, '0')}:{seconds.toString().padStart(2, '0')}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="dashboard">
        <div className="loading">
          <div className="spinner"></div>
          <p>Loading exam...</p>
        </div>
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="dashboard">
        <div className="error-message">Exam not found or you don&apos;t have access to this exam.</div>
      </div>
    );
  }

  if (questions.length === 0) {
    const availability = getExamAvailabilityStatus(exam, currentTime);

    return (
      <div className="dashboard">
        <div className="error-message">
          {availability.code === 'live' ? 'No questions available for this exam.' : availability.message}
        </div>
      </div>
    );
  }

  return (
    <div className="take-exam-container" ref={examContainerRef}>
      <div className="exam-header">
        <div className="exam-info">
          <h1>{exam.title}</h1>
          <p>Total Questions: {questions.length} | Duration: {exam.duration} minutes</p>
          <p>Section: {currentSectionData.title} | {currentSectionData.duration} minutes</p>
          <p>Answered: {answeredCount}/{questions.length}</p>
          <p>{availability.message}</p>
        </div>
        <div className="exam-timer">
          {countdownTarget ? (
            <Countdown
              key={`${currentSection}-${sectionStartedAt}`}
              date={Math.min(sectionTarget, countdownTarget)}
              renderer={countdownRenderer}
              onComplete={currentSection < examSections.length - 1 ? handleSectionComplete : handleTimeUp}
            />
          ) : null}
        </div>
      </div>

      {!examStarted ? (
        <div className="secure-exam-start">
          <div className="secure-exam-panel">
            <h2>Secure Exam Mode</h2>
            <p>Capture a live verification photo before starting. The same face must remain visible during the full test.</p>
            <div className="secure-check-list">
              <span>{cameraReady ? 'Camera connected' : 'Webcam permission required'}</span>
              <span>{verificationPhoto ? 'Verification photo captured' : 'Student face photo required'}</span>
              <span>Face mismatch will block and submit the test</span>
              <span>Fullscreen and tab-switch protection required</span>
            </div>
            {proctorMessage ? <div className="proctor-message">{proctorMessage}</div> : null}
            <div className="secure-start-actions">
              <button className="btn btn-secondary secure-start-btn" onClick={handleEnableCamera} disabled={cameraReady || verificationInProgress}>
                {cameraReady ? 'Camera Ready' : 'Enable Camera'}
              </button>
              <button className="btn btn-info secure-start-btn" onClick={captureVerificationPhoto} disabled={verificationInProgress}>
                {verificationInProgress ? 'Checking Face...' : verificationPhoto ? 'Retake Photo' : 'Capture Photo'}
              </button>
              <button className="btn btn-primary secure-start-btn" onClick={startSecureExam} disabled={!verificationPhoto || verificationInProgress}>
                Start Secure Exam
              </button>
            </div>
            {verificationPhoto ? (
              <div className="verification-photo-strip">
                <img src={verificationPhoto} alt="Verification snapshot" />
                <span>Verification photo locked for this attempt</span>
              </div>
            ) : null}
          </div>
          <video ref={attachProctorVideo} className="proctor-video-preview" muted playsInline autoPlay />
        </div>
      ) : null}

      {examStarted ? (
      <div className={`exam-content ${proctorBlocked ? 'exam-content-blocked' : ''}`}>
        <div className="question-navigation">
          <div className="progress-info">
            <span>Progress: {answeredCount}/{questions.length} answered</span>
            <span>Question {currentQuestion + 1} of {currentSectionQuestions.length}</span>
          </div>

          <div className="question-dots">
            {examSections.map((section, index) => (
              <button
                key={section._id || index}
                className={`dot ${index === currentSection ? 'active' : ''} ${completedSections.includes(index) ? 'answered' : 'unanswered'}`}
                disabled={index !== currentSection}
                title={section.title}
              >
                {index + 1}
              </button>
            ))}
          </div>

          <div className="question-dots">
            {currentSectionQuestions.map((question, index) => (
              <button
                key={question._id}
                className={`dot ${index === currentQuestion ? 'active' : ''} ${isQuestionAnswered(question, responses[question._id]) ? 'answered' : 'unanswered'}`}
                onClick={() => !proctorBlocked && setCurrentQuestion(index)}
                disabled={proctorBlocked}
                title={`Question ${index + 1}`}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>

        {currentQ && (
          <div className="question-area">
            <div className="question-card">
              <div className="question-header">
                <h3>Question {currentQuestion + 1}</h3>
                <span className="question-marks">Marks: {currentQ.marks}</span>
              </div>

              <p className="question-text">{currentQ.questionText}</p>

              {currentQ.questionImage ? (
                <div className="question-media">
                  <img src={getMediaUrl(currentQ.questionImage)} alt={`Question ${currentQuestion + 1}`} className="question-media-image" />
                </div>
              ) : null}

              {currentQ.questionType === 'text' ? (
                <div className="options-area">
                  <div className="exam-form-field exam-form-field-wide">
                    <span>{currentQ.answerInputType === 'multi-line' ? 'Write your answer' : 'Enter your answer'}</span>
                    {currentQ.answerInputType === 'multi-line' ? (
                      <textarea
                        rows="6"
                        value={responses[currentQ._id] || ''}
                        maxLength={currentQ.characterLimit || 150}
                        disabled={proctorBlocked || submitting}
                        onChange={(event) => handleTextAnswerChange(currentQ._id, event.target.value, currentQ.characterLimit || 150)}
                        placeholder="Type your answer here"
                      />
                    ) : (
                      <input
                        type="text"
                        value={responses[currentQ._id] || ''}
                        maxLength={currentQ.characterLimit || 150}
                        disabled={proctorBlocked || submitting}
                        onChange={(event) => handleTextAnswerChange(currentQ._id, event.target.value, currentQ.characterLimit || 150)}
                        placeholder="Type your answer here"
                      />
                    )}
                    <small className="exam-field-hint">
                      {(responses[currentQ._id] || '').length}/{currentQ.characterLimit || 150} characters
                    </small>
                  </div>
                </div>
              ) : (
                <div className="options-area">
                  {currentQ.options.map((option, optIndex) => (
                    <div
                      key={optIndex}
                      className={`option ${responses[currentQ._id] === optIndex ? 'selected' : ''}`}
                      onClick={() => handleOptionSelect(currentQ._id, optIndex)}
                      aria-disabled={proctorBlocked || submitting}
                    >
                      <div className="option-number">{String.fromCharCode(65 + optIndex)}</div>
                      <div className="option-text">{option}</div>
                      {responses[currentQ._id] === optIndex ? (
                        <div className="option-check">Selected</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="question-navigation-buttons">
              <button
                onClick={handlePrevQuestion}
                disabled={currentQuestion === 0 || proctorBlocked || submitting}
                className="btn btn-secondary"
              >
                Previous
              </button>

              <div className="navigation-center">
                <button
                  onClick={() => setResponses((prev) => ({ ...prev, [currentQ._id]: currentQ.questionType === 'text' ? '' : null }))}
                  className="btn btn-warning"
                  disabled={!isQuestionAnswered(currentQ, responses[currentQ._id]) || proctorBlocked || submitting}
                >
                  Clear Answer
                </button>

                {currentQuestion === questions.length - 1 ? (
                  <button
                    onClick={() => handleSubmit()}
                    disabled={submitting || proctorBlocked || !allSectionTimeComplete}
                    className="btn btn-danger"
                  >
                    {submitting ? 'Submitting...' : allSectionTimeComplete ? 'Submit Exam' : 'Locked Until Section Time Ends'}
                  </button>
                ) : (
                  <button
                    onClick={handleNextQuestion}
                    disabled={proctorBlocked || submitting}
                    className="btn btn-primary"
                  >
                    Next Question
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="exam-summary">
          <h4>Exam Summary</h4>
          <div className={`proctor-card ${proctorBlocked ? 'blocked' : ''}`}>
            <video ref={attachProctorVideo} className="proctor-video" muted playsInline autoPlay />
            <div>
              <strong>{proctorStatus}</strong>
              <span>Warnings: {proctorWarnings}/{MAX_PROCTOR_WARNINGS}</span>
              {proctorMessage ? <p>{proctorMessage}</p> : null}
            </div>
          </div>
          <div className="summary-stats">
            <div className="stat answered">
              <span className="stat-number">{answeredCount}</span>
              <span className="stat-label">Answered</span>
            </div>
            <div className="stat unanswered">
              <span className="stat-number">{questions.length - answeredCount}</span>
              <span className="stat-label">Remaining</span>
            </div>
            <div className="stat total">
              <span className="stat-number">{questions.length}</span>
              <span className="stat-label">Total</span>
            </div>
          </div>
        </div>
      </div>
      ) : null}
    </div>
  );
};

export default TakeExam;
