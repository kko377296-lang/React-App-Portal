import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Countdown from 'react-countdown';
import api from '../../services/api';

const ResultsHub = () => {
  const [results, setResults] = useState([]);
  const [leaders, setLeaders] = useState({});
  const [musicOn, setMusicOn] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const response = await api.get('/results');
        if (!mounted) return;
        const entries = response.data || [];
        setResults(entries);
        const published = entries.filter((item) => item.declarationStatus === 'published' && item.examId?._id);
        const uniqueExamIds = [...new Set(published.map((item) => item.examId._id))];
        const boards = await Promise.all(uniqueExamIds.map(async (id) => {
          try { return [id, (await api.get(`/exams/${id}/leaderboard`)).data]; }
          catch (_) { return [id, []]; }
        }));
        if (mounted) setLeaders(Object.fromEntries(boards));
      } catch (_) { if (mounted) setResults([]); }
    };
    load();
    const timer = window.setInterval(load, 30000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => () => {
    if (audioRef.current) {
      audioRef.current.oscillators.forEach((oscillator) => { try { oscillator.stop(); } catch (_) {} });
      audioRef.current.context.close();
    }
  }, []);

  const toggleMusic = async () => {
    if (musicOn) {
      if (audioRef.current) {
        audioRef.current.oscillators.forEach((oscillator) => { try { oscillator.stop(); } catch (_) {} });
        await audioRef.current.context.close();
        audioRef.current = null;
      }
      setMusicOn(false);
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const master = context.createGain();
    master.gain.value = 0.045;
    master.connect(context.destination);
    const oscillators = [261.63, 329.63, 392, 523.25].map((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      gain.gain.value = index === 0 ? 0.5 : 0.22;
      oscillator.connect(gain); gain.connect(master); oscillator.start();
      return oscillator;
    });
    audioRef.current = { context, oscillators };
    setMusicOn(true);
  };

  const pending = results.filter((item) => item.declarationStatus === 'pending');
  const featuredExam = results.find((item) => item.examId?._id && leaders[item.examId._id]?.length);
  const topStudent = featuredExam ? leaders[featuredExam.examId._id][0] : null;

  return <div className="student-result-page">
    <section className="student-result-hero">
      <div><span className="student-dashboard-kicker">Results center</span><h1>Your results & celebrations</h1>
        <p>Track upcoming result announcements and revisit published exam scores.</p></div>
      <button className="btn btn-primary" type="button" onClick={toggleMusic} aria-pressed={musicOn}>{musicOn ? 'Pause celebration music' : 'Play celebration music'}</button>
    </section>
    {pending.length > 0 && <section className="student-result-analysis-shell">
      <h2>Results countdown</h2><p>Your submitted exams are waiting for result declaration.</p>
      <div className="student-results-grid">{pending.map((item) => <article className="student-result-summary-card" key={item._id}>
        <div className="student-result-top"><h3>{item.examId?.title || 'Exam'}</h3><span>Pending</span></div>
        <p>{item.examId?.resultReleaseAt && new Date(item.examId.resultReleaseAt) > new Date()
          ? <>Results available in <strong><Countdown date={item.examId.resultReleaseAt} /></strong></>
          : 'The result will appear here when the administrator publishes it.'}</p>
        <Link to={`/student/result/${item._id}`} className="btn btn-secondary">View status</Link>
      </article>)}</div>
    </section>}
    {topStudent && <section className="student-result-spotlight">
      <div className="student-result-summary-copy"><span className="student-dashboard-kicker">Top student spotlight · {featuredExam.examId.title}</span>
        <h2>Congratulations, {topStudent.user?.name || 'Top student'}!</h2><p>Leading the leaderboard with {topStudent.score} out of {topStudent.totalMarks} marks.</p></div>
      <div className="student-result-hero-status pass"><span>Rank</span><strong>#{topStudent.rank}</strong></div>
    </section>}
    <section className="student-result-analysis-shell"><h2>Published results</h2>
      {results.filter((item) => item.declarationStatus === 'published').length === 0
        ? <p>No results have been published yet.</p>
        : <div className="student-results-grid">{results.filter((item) => item.declarationStatus === 'published').map((item) => <article className="student-result-summary-card" key={item._id}>
          <div className="student-result-top"><h3>{item.examId?.title || 'Exam'}</h3><span>{item.score}/{item.totalMarks}</span></div>
          <Link to={`/student/result/${item._id}`} className="btn btn-secondary">View result</Link>
        </article>)}</div>}
    </section>
  </div>;
};

export default ResultsHub;
