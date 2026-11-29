import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import { formatScheduleDateTime, toDateTimeLocalValue } from '../../utils/helpers';

const EditExam = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
    sections: [{ title: 'Main Section', description: '', duration: 60 }]
  });

  const steps = [
    { number: 1, title: 'Blueprint', subtitle: 'Core details' },
    { number: 2, title: 'Rules', subtitle: 'Scoring and access' },
    { number: 3, title: 'Review', subtitle: 'Final confirmation' }
  ];

  useEffect(() => {
    const fetchExam = async () => {
      try {
        const response = await api.get(`/exams/${id}`);
        setFormData({
          title: response.data.title || '',
          description: response.data.description || '',
          duration: response.data.duration || 60,
          totalMarks: response.data.totalMarks || 100,
          passingMarks: response.data.passingMarks || 40,
          negativeMarking: response.data.negativeMarking || false,
          negativeMarkingValue: response.data.negativeMarkingValue || 0.25,
          category: response.data.category || '',
          isActive: response.data.isActive ?? true,
          scheduledStart: toDateTimeLocalValue(response.data.scheduledStart),
          scheduledEnd: toDateTimeLocalValue(response.data.scheduledEnd),
          sections: response.data.sections?.length
            ? response.data.sections.map((section) => ({
              _id: section._id,
              title: section.title || 'Section',
              description: section.description || '',
              duration: section.duration || 1
            }))
            : [{ title: 'Main Section', description: '', duration: response.data.duration || 60 }]
        });
      } catch (error) {
        console.error('Error fetching exam:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchExam();
  }, [id]);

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
    updateSections(formData.sections.map((section, sectionIndex) => (
      sectionIndex === index ? { ...section, [field]: value } : section
    )));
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
      alert('Please fix the highlighted fields before updating the exam.');
      return;
    }

    setSaving(true);

    try {
      const examData = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        duration: parseInt(sectionDuration, 10),
        sections: formData.sections.map((section) => ({
          _id: section._id,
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

      await api.put(`/exams/${id}`, examData);
      alert('Exam updated successfully.');
      navigate('/admin/exams');
    } catch (error) {
      console.error('Error updating exam:', error);
      const errorMessage = error.response?.data?.message || 'Failed to update exam. Please try again.';
      alert(`Error: ${errorMessage}`);
    } finally {
      setSaving(false);
    }
  };

  const renderCurrentStep = () => {
    if (currentStep === 1) {
      return (
        <section className="exam-wizard-panel">
          <div className="exam-wizard-panel-header">
            <div>
              <h3>Refine the exam blueprint</h3>
              <p>Update the exam identity and core delivery settings before adjusting rules.</p>
            </div>
          </div>

          <div className="exam-form-grid">
            <label className="exam-form-field exam-form-field-wide">
              <span>Exam Title</span>
              <input type="text" name="title" value={formData.title} onChange={handleInputChange} className={errors.title ? 'error' : ''} />
              {errors.title ? <small className="error-text">{errors.title}</small> : null}
            </label>

            <label className="exam-form-field">
              <span>Category</span>
              <input type="text" name="category" value={formData.category} onChange={handleInputChange} className={errors.category ? 'error' : ''} />
              {errors.category ? <small className="error-text">{errors.category}</small> : null}
            </label>

            <label className="exam-form-field">
              <span>Total Duration</span>
              <input type="number" name="duration" min="1" max="300" value={sectionDuration} readOnly className={errors.duration ? 'error' : ''} />
              <small className="exam-field-hint">Calculated from section timers.</small>
              {errors.duration ? <small className="error-text">{errors.duration}</small> : null}
            </label>

            <label className="exam-form-field">
              <span>Total Marks</span>
              <input type="number" name="totalMarks" min="1" max="1000" value={formData.totalMarks} onChange={handleInputChange} className={errors.totalMarks ? 'error' : ''} />
              {errors.totalMarks ? <small className="error-text">{errors.totalMarks}</small> : null}
            </label>

            <label className="exam-form-field exam-form-field-wide">
              <span>Description</span>
              <textarea name="description" rows="5" value={formData.description} onChange={handleInputChange} />
            </label>

            <div className="exam-form-field exam-form-field-wide">
              <span>Exam Sections</span>
              <div className="admin-option-list">
                {formData.sections.map((section, index) => (
                  <div key={section._id || index} className="admin-option-row">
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
              <small className="exam-field-hint">Students advance section by section and cannot submit before all section timers complete.</small>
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
              <h3>Adjust rules and publishing state</h3>
              <p>Control passing thresholds, scoring behavior, and whether the exam should remain visible to students.</p>
            </div>
          </div>

          <div className="exam-rule-layout">
            <div className="exam-form-grid">
              <label className="exam-form-field">
                <span>Passing Marks</span>
                <input type="number" name="passingMarks" min="0" max={formData.totalMarks} value={formData.passingMarks} onChange={handleInputChange} className={errors.passingMarks ? 'error' : ''} />
                <small className="exam-field-hint">{formData.passingMarks}/{formData.totalMarks} required to pass ({passPercentage}%).</small>
                {errors.passingMarks ? <small className="error-text">{errors.passingMarks}</small> : null}
              </label>

              <div className="exam-setting-card">
                <label className="exam-toggle-row">
                  <input type="checkbox" name="negativeMarking" checked={formData.negativeMarking} onChange={handleInputChange} />
                  <div>
                    <strong>Enable negative marking</strong>
                    <span>Deduct marks for wrong answers.</span>
                  </div>
                </label>
                {formData.negativeMarking ? (
                  <label className="exam-form-field">
                    <span>Negative Marking Value</span>
                    <input type="number" name="negativeMarkingValue" step="0.01" min="0.01" max="1" value={formData.negativeMarkingValue} onChange={handleInputChange} className={errors.negativeMarkingValue ? 'error' : ''} />
                    {errors.negativeMarkingValue ? <small className="error-text">{errors.negativeMarkingValue}</small> : null}
                  </label>
                ) : null}
              </div>

              <div className="exam-setting-card">
                <label className="exam-toggle-row">
                  <input type="checkbox" name="isActive" checked={formData.isActive} onChange={handleInputChange} />
                  <div>
                    <strong>Exam is active</strong>
                    <span>When active, students can see this exam in their exam library.</span>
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
                  <small className="exam-field-hint">Leave blank if the exam should become available immediately when active.</small>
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
                  <small className="exam-field-hint">Optional. Students will be blocked once this time passes.</small>
                  {errors.scheduledEnd ? <small className="error-text">{errors.scheduledEnd}</small> : null}
                </label>
              </div>
            </div>

            <aside className="exam-setup-preview">
              <h4>Updated Setup Preview</h4>
              <div className="exam-setup-metric"><span>Section Time</span><strong>{sectionDuration} minutes</strong></div>
              <div className="exam-setup-metric"><span>Marks</span><strong>{formData.totalMarks} total</strong></div>
              <div className="exam-setup-metric"><span>Pass Threshold</span><strong>{passPercentage}%</strong></div>
              <div className="exam-setup-metric"><span>Scoring</span><strong>{formData.negativeMarking ? `Penalty -${formData.negativeMarkingValue}` : 'Standard'}</strong></div>
              <div className="exam-setup-metric"><span>Status</span><strong>{formData.isActive ? 'Active' : 'Inactive'}</strong></div>
              <div className="exam-setup-metric"><span>Start Time</span><strong>{formatScheduleDateTime(formData.scheduledStart)}</strong></div>
              <div className="exam-setup-metric"><span>End Time</span><strong>{formatScheduleDateTime(formData.scheduledEnd)}</strong></div>
            </aside>
          </div>
        </section>
      );
    }

    return (
      <section className="exam-wizard-panel">
        <div className="exam-wizard-panel-header">
          <div>
            <h3>Review and update</h3>
            <p>Confirm the final setup before saving your changes to this exam.</p>
          </div>
        </div>

        <div className="exam-review-layout">
          <div className="exam-review-card">
            <h4>Updated Summary</h4>
            <div className="exam-review-grid">
              <div className="exam-review-item"><span>Title</span><strong>{formData.title || 'Not added yet'}</strong></div>
              <div className="exam-review-item"><span>Category</span><strong>{formData.category || 'Not added yet'}</strong></div>
              <div className="exam-review-item"><span>Description</span><strong>{formData.description || 'No description provided'}</strong></div>
              <div className="exam-review-item"><span>Duration</span><strong>{sectionDuration} minutes</strong></div>
              <div className="exam-review-item"><span>Sections</span><strong>{formData.sections.map((section) => `${section.title} (${section.duration}m)`).join(', ')}</strong></div>
              <div className="exam-review-item"><span>Total Marks</span><strong>{formData.totalMarks}</strong></div>
              <div className="exam-review-item"><span>Passing Marks</span><strong>{formData.passingMarks} ({passPercentage}%)</strong></div>
              <div className="exam-review-item"><span>Negative Marking</span><strong>{formData.negativeMarking ? `Enabled (${formData.negativeMarkingValue})` : 'Disabled'}</strong></div>
              <div className="exam-review-item"><span>Status</span><strong>{formData.isActive ? 'Active' : 'Inactive'}</strong></div>
              <div className="exam-review-item"><span>Scheduled Start</span><strong>{formatScheduleDateTime(formData.scheduledStart)}</strong></div>
              <div className="exam-review-item"><span>Scheduled End</span><strong>{formatScheduleDateTime(formData.scheduledEnd)}</strong></div>
            </div>
          </div>

          <div className="exam-review-card exam-review-notes">
            <h4>After saving</h4>
            <ul>
              <li>The updated exam returns to exam management.</li>
              <li>You can continue to questions or analytics from the exam list.</li>
              <li>Student visibility updates immediately when active status or schedule changes.</li>
            </ul>
          </div>
        </div>
      </section>
    );
  };

  if (loading) {
    return <div className="loading">Loading exam editor...</div>;
  }

  return (
    <div className="exam-creation-page">
      <section className="exam-creation-hero">
        <div>
          <span className="exam-creation-kicker">Exam editor</span>
          <h1>Update this exam with confidence</h1>
          <p>Make structured changes to the blueprint, scoring model, and publishing state without losing context.</p>
        </div>
        <Link to="/admin/exams" className="btn btn-secondary">Back to Exams</Link>
      </section>

      <section className="exam-creation-overview">
        <div className="exam-progress-card">
          <span className="exam-progress-label">Progress</span>
          <strong>Step {currentStep} of {steps.length}</strong>
          <div className="exam-progress-track"><div className="exam-progress-fill" style={{ width: `${completion}%` }}></div></div>
        </div>

        <div className="exam-overview-card">
          <span className="exam-progress-label">Current Exam</span>
          <strong>{formData.title || 'Untitled exam'}</strong>
          <p>{formData.category || 'Choose a category to classify this assessment.'}</p>
        </div>
      </section>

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

      <form onSubmit={handleSubmit} className="exam-creation-form-shell">
        {renderCurrentStep()}
        <div className="exam-wizard-actions">
          <div>{currentStep > 1 ? <button type="button" onClick={handleBack} className="btn btn-secondary">Previous Step</button> : null}</div>
          <div className="exam-wizard-actions-right">
            {currentStep < steps.length ? (
              <button type="button" onClick={handleNext} className="btn btn-primary">Continue</button>
            ) : (
              <button type="submit" disabled={saving} className="btn btn-success">{saving ? 'Updating Exam...' : 'Update Exam'}</button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default EditExam;
