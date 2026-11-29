import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { formatScheduleDateTime } from '../../utils/helpers';

const CreateExam = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [errors, setErrors] = useState({});
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    duration: 60,
    totalMarks: 100,
    passingMarks: 40,
    negativeMarking: false,
    negativeMarkingValue: 0.25,
    category: '',
    isActive: true,
    scheduledStart: '',
    scheduledEnd: '',
    sections: [
      { title: 'Section A', description: '', duration: 30 },
      { title: 'Section B', description: '', duration: 30 }
    ]
  });

  const steps = [
    { number: 1, title: 'Blueprint', subtitle: 'Core details' },
    { number: 2, title: 'Rules', subtitle: 'Scoring and access' },
    { number: 3, title: 'Review', subtitle: 'Final confirmation' }
  ];

  const completion = ((currentStep - 1) / (steps.length - 1)) * 100;
  const passPercentage = formData.totalMarks > 0
    ? ((Number(formData.passingMarks) / Number(formData.totalMarks)) * 100).toFixed(1)
    : '0.0';
  const sectionDuration = formData.sections.reduce((sum, section) => sum + Number(section.duration || 0), 0);

  const updateSections = (sections) => {
    const nextDuration = sections.reduce((sum, section) => sum + Number(section.duration || 0), 0);

    setFormData((currentData) => ({
      ...currentData,
      duration: nextDuration || currentData.duration,
      sections
    }));
  };

  const handleSectionChange = (index, field, value) => {
    const nextSections = formData.sections.map((section, sectionIndex) => (
      sectionIndex === index ? { ...section, [field]: value } : section
    ));
    updateSections(nextSections);
  };

  const addSection = () => {
    updateSections([
      ...formData.sections,
      { title: `Section ${String.fromCharCode(65 + formData.sections.length)}`, description: '', duration: 15 }
    ]);
  };

  const removeSection = (index) => {
    if (formData.sections.length <= 1) return;
    updateSections(formData.sections.filter((_, sectionIndex) => sectionIndex !== index));
  };

  const handleInputChange = (event) => {
    const { name, value, type, checked } = event.target;
    const nextValue = type === 'checkbox' ? checked : value;

    setFormData((currentData) => ({
      ...currentData,
      [name]: nextValue
    }));

    if (errors[name]) {
      setErrors((currentErrors) => ({
        ...currentErrors,
        [name]: ''
      }));
    }
  };

  const validateStep = (step) => {
    const nextErrors = {};

    if (step === 1) {
      if (!formData.title.trim()) nextErrors.title = 'Exam title is required';
      if (!formData.category.trim()) nextErrors.category = 'Exam category is required';
      if (!sectionDuration || Number(sectionDuration) < 1) nextErrors.duration = 'Total section duration must be at least 1 minute';
      if (!formData.totalMarks || Number(formData.totalMarks) < 1) nextErrors.totalMarks = 'Total marks must be at least 1';
      formData.sections.forEach((section, index) => {
        if (!String(section.title || '').trim()) nextErrors[`sectionTitle${index}`] = 'Section name is required';
        if (!section.duration || Number(section.duration) < 1) nextErrors[`sectionDuration${index}`] = 'Section time must be at least 1 minute';
      });
    }

    if (step === 2 || step === 3) {
      if (Number(formData.passingMarks) > Number(formData.totalMarks)) {
        nextErrors.passingMarks = 'Passing marks cannot exceed total marks';
      }

      if (formData.negativeMarking && (!formData.negativeMarkingValue || Number(formData.negativeMarkingValue) < 0)) {
        nextErrors.negativeMarkingValue = 'Negative marking value must be positive';
      }

      if (formData.scheduledStart && formData.scheduledEnd) {
        const scheduledStart = new Date(formData.scheduledStart);
        const scheduledEnd = new Date(formData.scheduledEnd);

        if (scheduledEnd <= scheduledStart) {
          nextErrors.scheduledEnd = 'Scheduled end must be later than the start time';
        }
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((current) => Math.min(current + 1, steps.length));
    }
  };

  const handleBack = () => {
    setCurrentStep((current) => Math.max(current - 1, 1));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validateStep(3)) {
      alert('Please fix the highlighted fields before creating the exam.');
      return;
    }

    setLoading(true);

    try {
      const examData = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        duration: parseInt(sectionDuration, 10),
        sections: formData.sections.map((section) => ({
          title: section.title.trim(),
          description: section.description.trim(),
          duration: parseInt(section.duration, 10)
        })),
        totalMarks: parseInt(formData.totalMarks, 10),
        passingMarks: parseInt(formData.passingMarks, 10),
        negativeMarking: formData.negativeMarking,
        negativeMarkingValue: formData.negativeMarking ? parseFloat(formData.negativeMarkingValue) : 0,
        category: formData.category.trim(),
        isActive: formData.isActive,
        scheduledStart: formData.scheduledStart ? new Date(formData.scheduledStart).toISOString() : null,
        scheduledEnd: formData.scheduledEnd ? new Date(formData.scheduledEnd).toISOString() : null
      };

      const response = await api.post('/exams/create', examData);
      alert('Exam created successfully. Next, add questions for this exam.');
      navigate(`/admin/exam/${response.data._id}/questions`);
    } catch (error) {
      console.error('Error creating exam:', error);
      if (error.response?.status === 403) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('role');
        alert('Your session is not using an admin account. Please log in again with an admin account.');
        navigate('/login', { replace: true });
        return;
      }
      const errorMessage = error.response?.data?.message || 'Failed to create exam. Please try again.';
      alert(`Error: ${errorMessage}`);
    } finally {
      setLoading(false);
    }
  };

  const renderStepNavigation = () => (
    <div className="exam-wizard-steps">
      {steps.map((step) => (
        <div key={step.number} className={`exam-wizard-step ${currentStep === step.number ? 'active' : ''} ${currentStep > step.number ? 'complete' : ''}`}>
          <div className="exam-wizard-badge">{step.number}</div>
          <div>
            <strong>{step.title}</strong>
            <span>{step.subtitle}</span>
          </div>
        </div>
      ))}
    </div>
  );

  const renderCurrentStep = () => {
    if (currentStep === 1) {
      return (
        <section className="exam-wizard-panel">
          <div className="exam-wizard-panel-header">
            <div>
              <h3>Build the exam blueprint</h3>
              <p>Start with the identity of the assessment and the main delivery settings.</p>
            </div>
          </div>

          <div className="exam-form-grid">
            <label className="exam-form-field exam-form-field-wide">
              <span>Exam Title</span>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleInputChange}
                placeholder="Example: JavaScript Fundamentals Assessment"
                className={errors.title ? 'error' : ''}
              />
              {errors.title ? <small className="error-text">{errors.title}</small> : null}
            </label>

            <label className="exam-form-field">
              <span>Category</span>
              <input
                type="text"
                name="category"
                value={formData.category}
                onChange={handleInputChange}
                placeholder="Example: Programming"
                className={errors.category ? 'error' : ''}
              />
              {errors.category ? <small className="error-text">{errors.category}</small> : null}
            </label>

            <label className="exam-form-field">
              <span>Total Duration</span>
              <input
                type="number"
                name="duration"
                min="1"
                max="300"
                value={sectionDuration}
                readOnly
                className={errors.duration ? 'error' : ''}
              />
              <small className="exam-field-hint">Calculated from section timers.</small>
              {errors.duration ? <small className="error-text">{errors.duration}</small> : null}
            </label>

            <label className="exam-form-field">
              <span>Total Marks</span>
              <input
                type="number"
                name="totalMarks"
                min="1"
                max="1000"
                value={formData.totalMarks}
                onChange={handleInputChange}
                className={errors.totalMarks ? 'error' : ''}
              />
              {errors.totalMarks ? <small className="error-text">{errors.totalMarks}</small> : null}
            </label>

            <label className="exam-form-field exam-form-field-wide">
              <span>Description</span>
              <textarea
                name="description"
                rows="5"
                value={formData.description}
                onChange={handleInputChange}
                placeholder="Describe what this exam covers, who it is for, and what students should expect."
              />
            </label>

            <div className="exam-form-field exam-form-field-wide">
              <span>Exam Sections</span>
              <div className="admin-option-list">
                {formData.sections.map((section, index) => (
                  <div key={index} className="admin-option-row">
                    <input
                      type="text"
                      value={section.title}
                      onChange={(event) => handleSectionChange(index, 'title', event.target.value)}
                      placeholder={`Section ${index + 1} name`}
                      className={errors[`sectionTitle${index}`] ? 'error' : ''}
                    />
                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={section.duration}
                      onChange={(event) => handleSectionChange(index, 'duration', event.target.value)}
                      className={errors[`sectionDuration${index}`] ? 'error' : ''}
                    />
                    <input
                      type="text"
                      value={section.description}
                      onChange={(event) => handleSectionChange(index, 'description', event.target.value)}
                      placeholder="Short focus note"
                    />
                    {formData.sections.length > 1 ? (
                      <button type="button" className="btn btn-danger" onClick={() => removeSection(index)}>Remove</button>
                    ) : null}
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-secondary" onClick={addSection}>Add Section</button>
              <small className="exam-field-hint">Students move through these sections one timer at a time and cannot submit before all section timers complete.</small>
            </div>
          </div>
        </section>
      );
    }

    if (currentStep === 2) {
      return (
        <section className="exam-wizard-panel">
          <div className="exam-wizard-panel-header">
            <div>
              <h3>Set exam rules and visibility</h3>
              <p>Configure pass thresholds, scoring behavior, and whether the exam should be available immediately.</p>
            </div>
          </div>

          <div className="exam-rule-layout">
            <div className="exam-form-grid">
              <label className="exam-form-field">
                <span>Passing Marks</span>
                <input
                  type="number"
                  name="passingMarks"
                  min="0"
                  max={formData.totalMarks}
                  value={formData.passingMarks}
                  onChange={handleInputChange}
                  className={errors.passingMarks ? 'error' : ''}
                />
                <small className="exam-field-hint">
                  Students must score {formData.passingMarks}/{formData.totalMarks} to pass ({passPercentage}%).
                </small>
                {errors.passingMarks ? <small className="error-text">{errors.passingMarks}</small> : null}
              </label>

              <div className="exam-setting-card">
                <label className="exam-toggle-row">
                  <input
                    type="checkbox"
                    name="negativeMarking"
                    checked={formData.negativeMarking}
                    onChange={handleInputChange}
                  />
                  <div>
                    <strong>Enable negative marking</strong>
                    <span>Deduct marks for wrong answers.</span>
                  </div>
                </label>

                {formData.negativeMarking ? (
                  <label className="exam-form-field">
                    <span>Negative Marking Value</span>
                    <input
                      type="number"
                      name="negativeMarkingValue"
                      step="0.01"
                      min="0.01"
                      max="1"
                      value={formData.negativeMarkingValue}
                      onChange={handleInputChange}
                      className={errors.negativeMarkingValue ? 'error' : ''}
                    />
                    <small className="exam-field-hint">Example: `0.25` deducts one quarter mark per wrong answer.</small>
                    {errors.negativeMarkingValue ? <small className="error-text">{errors.negativeMarkingValue}</small> : null}
                  </label>
                ) : null}
              </div>

              <div className="exam-setting-card">
                <label className="exam-toggle-row">
                  <input
                    type="checkbox"
                    name="isActive"
                    checked={formData.isActive}
                    onChange={handleInputChange}
                  />
                  <div>
                    <strong>Activate on creation</strong>
                    <span>Students can see and take this exam immediately after setup.</span>
                  </div>
                </label>
              </div>

              <div className="exam-setting-card">
                <label className="exam-form-field">
                  <span>Scheduled Start</span>
                  <input
                    type="datetime-local"
                    name="scheduledStart"
                    value={formData.scheduledStart}
                    onChange={handleInputChange}
                  />
                  <small className="exam-field-hint">Leave blank to make the exam available as soon as it is active.</small>
                </label>

                <label className="exam-form-field">
                  <span>Scheduled End</span>
                  <input
                    type="datetime-local"
                    name="scheduledEnd"
                    value={formData.scheduledEnd}
                    onChange={handleInputChange}
                    className={errors.scheduledEnd ? 'error' : ''}
                  />
                  <small className="exam-field-hint">Optional. If set, students can only take the exam within this window.</small>
                  {errors.scheduledEnd ? <small className="error-text">{errors.scheduledEnd}</small> : null}
                </label>
              </div>
            </div>

            <aside className="exam-setup-preview">
              <h4>Live Setup Preview</h4>
              <div className="exam-setup-metric">
                <span>Section Time</span>
                <strong>{sectionDuration} minutes</strong>
              </div>
              <div className="exam-setup-metric">
                <span>Marks</span>
                <strong>{formData.totalMarks} total</strong>
              </div>
              <div className="exam-setup-metric">
                <span>Pass Threshold</span>
                <strong>{passPercentage}%</strong>
              </div>
              <div className="exam-setup-metric">
                <span>Scoring Model</span>
                <strong>{formData.negativeMarking ? `Penalty -${formData.negativeMarkingValue}` : 'Standard scoring'}</strong>
              </div>
              <div className="exam-setup-metric">
                <span>Status</span>
                <strong>{formData.isActive ? 'Active after creation' : 'Saved as inactive'}</strong>
              </div>
              <div className="exam-setup-metric">
                <span>Start Time</span>
                <strong>{formatScheduleDateTime(formData.scheduledStart)}</strong>
              </div>
              <div className="exam-setup-metric">
                <span>End Time</span>
                <strong>{formatScheduleDateTime(formData.scheduledEnd)}</strong>
              </div>
            </aside>
          </div>
        </section>
      );
    }

    return (
      <section className="exam-wizard-panel">
        <div className="exam-wizard-panel-header">
          <div>
            <h3>Review before launch</h3>
            <p>Double-check the setup, then create the exam and continue to question authoring.</p>
          </div>
        </div>

        <div className="exam-review-layout">
          <div className="exam-review-card">
            <h4>Exam Summary</h4>
            <div className="exam-review-grid">
              <div className="exam-review-item">
                <span>Title</span>
                <strong>{formData.title || 'Not added yet'}</strong>
              </div>
              <div className="exam-review-item">
                <span>Category</span>
                <strong>{formData.category || 'Not added yet'}</strong>
              </div>
              <div className="exam-review-item">
                <span>Description</span>
                <strong>{formData.description || 'No description provided'}</strong>
              </div>
              <div className="exam-review-item">
                <span>Duration</span>
                <strong>{sectionDuration} minutes</strong>
              </div>
              <div className="exam-review-item">
                <span>Sections</span>
                <strong>{formData.sections.map((section) => `${section.title} (${section.duration}m)`).join(', ')}</strong>
              </div>
              <div className="exam-review-item">
                <span>Total Marks</span>
                <strong>{formData.totalMarks}</strong>
              </div>
              <div className="exam-review-item">
                <span>Passing Marks</span>
                <strong>{formData.passingMarks} ({passPercentage}%)</strong>
              </div>
              <div className="exam-review-item">
                <span>Negative Marking</span>
                <strong>{formData.negativeMarking ? `Enabled (${formData.negativeMarkingValue})` : 'Disabled'}</strong>
              </div>
              <div className="exam-review-item">
                <span>Status</span>
                <strong>{formData.isActive ? 'Active' : 'Inactive'}</strong>
              </div>
              <div className="exam-review-item">
                <span>Scheduled Start</span>
                <strong>{formatScheduleDateTime(formData.scheduledStart)}</strong>
              </div>
              <div className="exam-review-item">
                <span>Scheduled End</span>
                <strong>{formatScheduleDateTime(formData.scheduledEnd)}</strong>
              </div>
            </div>
          </div>

          <div className="exam-review-card exam-review-notes">
            <h4>What happens next</h4>
            <ul>
              <li>The exam is created in the admin workspace.</li>
              <li>You are redirected to add questions.</li>
              <li>Students can access it only when the active schedule window allows it.</li>
              <li>You can still edit settings later from exam management.</li>
            </ul>
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="exam-creation-page">
      <section className="exam-creation-hero">
        <div>
          <span className="exam-creation-kicker">Authoring workspace</span>
          <h1>Create an exam with confidence</h1>
          <p>Use the guided flow below to shape the assessment, configure rules, and publish a setup that is ready for questions.</p>
        </div>

        <Link to="/admin/exams" className="btn btn-secondary">
          Back to Exams
        </Link>
      </section>

      <section className="exam-creation-overview">
        <div className="exam-progress-card">
          <span className="exam-progress-label">Progress</span>
          <strong>Step {currentStep} of {steps.length}</strong>
          <div className="exam-progress-track">
            <div className="exam-progress-fill" style={{ width: `${completion}%` }}></div>
          </div>
        </div>

        <div className="exam-overview-card">
          <span className="exam-progress-label">Current Setup</span>
          <strong>{formData.title || 'Untitled exam'}</strong>
          <p>{formData.category || 'Choose a category to organize this exam.'}</p>
        </div>
      </section>

      {renderStepNavigation()}

      <form onSubmit={handleSubmit} className="exam-creation-form-shell">
        {renderCurrentStep()}

        <div className="exam-wizard-actions">
          <div>
            {currentStep > 1 ? (
              <button type="button" onClick={handleBack} className="btn btn-secondary">
                Previous Step
              </button>
            ) : null}
          </div>

          <div className="exam-wizard-actions-right">
            {currentStep < steps.length ? (
              <button type="button" onClick={handleNext} className="btn btn-primary">
                Continue
              </button>
            ) : (
              <button type="submit" disabled={loading} className="btn btn-success">
                {loading ? 'Creating Exam...' : 'Create Exam'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default CreateExam;
