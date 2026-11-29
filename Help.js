import React from 'react';

const Help = () => {
  return (
    <div className="student-help-page">
      <section className="student-section-hero">
        <div>
          <span className="student-dashboard-kicker">Support center</span>
          <h1>Help, exam tips, and feedback</h1>
          <p>Find quick answers, preparation guidance, and the right path when something goes wrong.</p>
        </div>
      </section>

      <section className="student-help-grid">
        <article className="student-help-card">
          <h3>Before you start an exam</h3>
          <ul>
            <li>Check your internet connection and device battery.</li>
            <li>Read the exam duration, marks, and negative marking rules carefully.</li>
            <li>Close unnecessary tabs and apps before starting.</li>
          </ul>
        </article>

        <article className="student-help-card">
          <h3>If your exam is interrupted</h3>
          <ul>
            <li>Refresh only if the page becomes completely unresponsive.</li>
            <li>Take a screenshot if you see an error message.</li>
            <li>Contact your admin with the exam name and approximate time.</li>
          </ul>
        </article>

        <article className="student-help-card">
          <h3>Feedback and support</h3>
          <ul>
            <li>Use the profile page to confirm your account details are correct.</li>
            <li>Report missing exams or wrong results to your portal administrator.</li>
            <li>Share suggestions to improve the student experience.</li>
          </ul>
        </article>
      </section>
    </div>
  );
};

export default Help;
