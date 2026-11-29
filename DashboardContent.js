import React from 'react';
import { Link } from 'react-router-dom';
import { Doughnut, Line } from 'react-chartjs-2';

const DashboardContent = ({ stats, performanceData, examTypeData, aiInsights }) => {
  const spotlightInsight = aiInsights[0];
  const additionalInsights = aiInsights.slice(1);

  return (
    <div className="admin-dashboard-page">
      <section className="admin-dashboard-hero">
        <div className="admin-dashboard-hero-copy">
          <span className="admin-dashboard-kicker">Mission control</span>
          <h2>Run the exam platform from one clear command center</h2>
          <p>
            Track learner momentum, monitor exam inventory, and surface important performance signals without losing sight of the next action.
          </p>

          <div className="admin-dashboard-hero-actions">
            <Link to="/admin/create-exam" className="btn btn-primary">Create Exam</Link>
            <Link to="/admin/results" className="btn btn-secondary">Open Results</Link>
          </div>
        </div>

        <div className="admin-dashboard-hero-panel">
          <div className="admin-dashboard-mini-stat">
            <span>Students</span>
            <strong>{stats.activeStudents.toLocaleString()}</strong>
          </div>
          <div className="admin-dashboard-mini-stat">
            <span>Exams</span>
            <strong>{stats.ongoingExams}</strong>
          </div>
          <div className="admin-dashboard-mini-stat">
            <span>Average Score</span>
            <strong>{stats.averageScore}%</strong>
          </div>
          <div className="admin-dashboard-mini-stat">
            <span>Status</span>
            <strong>{stats.serverStatus}</strong>
          </div>
        </div>
      </section>

      <section className="admin-dashboard-stats">
        <article className="admin-dashboard-stat-card cyan">
          <span className="admin-stat-label">Active Students</span>
          <strong>{stats.activeStudents.toLocaleString()}</strong>
          <p>Learners currently participating in the platform.</p>
        </article>

        <article className="admin-dashboard-stat-card amber">
          <span className="admin-stat-label">Exam Inventory</span>
          <strong>{stats.ongoingExams}</strong>
          <p>Total exams managed from the admin workspace.</p>
        </article>

        <article className="admin-dashboard-stat-card violet">
          <span className="admin-stat-label">Average Performance</span>
          <strong>{stats.averageScore}%</strong>
          <p>Overall score trend across submitted results.</p>
        </article>

        <article className="admin-dashboard-stat-card emerald">
          <span className="admin-stat-label">Platform Health</span>
          <strong>{stats.serverStatus}</strong>
          <p>Current operational state of the exam portal.</p>
        </article>
      </section>

      <section className="admin-dashboard-grid">
        <article className="admin-dashboard-panel admin-dashboard-panel-wide">
          <div className="admin-panel-heading">
            <div>
              <h3>Performance Overview</h3>
              <p>Submission activity over time across the portal.</p>
            </div>
            <Link to="/admin/results" className="admin-text-link">View details</Link>
          </div>

          <div className="admin-dashboard-chart">
            <Line
              data={performanceData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    labels: {
                      color: '#dbeafe'
                    }
                  }
                },
                scales: {
                  y: {
                    grid: {
                      color: 'rgba(148, 163, 184, 0.16)'
                    },
                    ticks: {
                      color: '#cbd5e1'
                    }
                  },
                  x: {
                    grid: {
                      color: 'rgba(148, 163, 184, 0.12)'
                    },
                    ticks: {
                      color: '#cbd5e1'
                    }
                  }
                }
              }}
            />
          </div>
        </article>

        <article className="admin-dashboard-panel">
          <div className="admin-panel-heading">
            <div>
              <h3>Exam Mix</h3>
              <p>Distribution of exam categories currently in the system.</p>
            </div>
          </div>

          <div className="admin-dashboard-chart compact">
            <Doughnut
              data={examTypeData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    position: 'bottom',
                    labels: {
                      color: '#dbeafe'
                    }
                  }
                }
              }}
            />
          </div>
        </article>
      </section>

      <section className="admin-dashboard-grid">
        <article className="admin-dashboard-panel admin-dashboard-panel-wide">
          <div className="admin-panel-heading">
            <div>
              <h3>Priority Insight</h3>
              <p>Keep the highest-impact signal front and center for fast action.</p>
            </div>
          </div>

          {spotlightInsight ? (
            <div className={`admin-insight-spotlight ${spotlightInsight.type}`}>
              <div className="admin-insight-topline">
                <span className="admin-insight-chip">{spotlightInsight.exam}</span>
                <span className="admin-insight-chip subtle">{spotlightInsight.severity}</span>
              </div>
              <h4>{spotlightInsight.message}</h4>
              <div className="admin-dashboard-hero-actions">
                <Link to="/admin/results" className="btn btn-primary">Review Results</Link>
                <Link to="/admin/exams" className="btn btn-secondary">Open Exams</Link>
              </div>
            </div>
          ) : (
            <div className="admin-dashboard-empty">No insights are available yet.</div>
          )}
        </article>

        <article className="admin-dashboard-panel">
          <div className="admin-panel-heading">
            <div>
              <h3>Quick Actions</h3>
              <p>Jump into the most common admin workflows.</p>
            </div>
          </div>

          <div className="admin-quick-actions">
            <Link to="/admin/create-exam" className="admin-action-tile">
              <strong>Create Exam</strong>
              <span>Launch a new assessment flow.</span>
            </Link>
            <Link to="/admin/students" className="admin-action-tile">
              <strong>Manage Students</strong>
              <span>Review learner activity and accounts.</span>
            </Link>
            <Link to="/admin/results" className="admin-action-tile">
              <strong>Results Center</strong>
              <span>Inspect score trends and submissions.</span>
            </Link>
            <Link to="/admin/settings" className="admin-action-tile">
              <strong>System Settings</strong>
              <span>Check platform health and defaults.</span>
            </Link>
          </div>
        </article>
      </section>

      <section className="admin-dashboard-panel">
        <div className="admin-panel-heading">
          <div>
            <h3>More Insights</h3>
            <p>Additional performance and quality signals generated from recent activity.</p>
          </div>
        </div>

        <div className="admin-insight-list">
          {additionalInsights.length === 0 ? (
            <div className="admin-dashboard-empty">No additional insights right now.</div>
          ) : (
            additionalInsights.map((insight) => (
              <article key={insight.id} className={`admin-insight-row ${insight.type}`}>
                <div>
                  <span className="admin-insight-chip">{insight.exam}</span>
                  <h4>{insight.message}</h4>
                </div>
                <span className="admin-insight-chip subtle">{insight.severity}</span>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
};

export default DashboardContent;
