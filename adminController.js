const User = require('../models/User');
const Exam = require('../models/Exam');
const Result = require('../models/Result');

const buildScoreBuckets = (results) => {
  const scoreDistribution = {
    '0-25%': 0,
    '26-50%': 0,
    '51-75%': 0,
    '76-100%': 0
  };

  results.forEach((result) => {
    const percentage = result.totalMarks > 0 ? (result.score / result.totalMarks) * 100 : 0;

    if (percentage <= 25) scoreDistribution['0-25%'] += 1;
    else if (percentage <= 50) scoreDistribution['26-50%'] += 1;
    else if (percentage <= 75) scoreDistribution['51-75%'] += 1;
    else scoreDistribution['76-100%'] += 1;
  });

  return scoreDistribution;
};

exports.getDashboardStats = async (req, res) => {
  try {
    const totalStudents = await User.countDocuments({ role: 'student' });
    const totalExams = await Exam.countDocuments();
    const allResults = await Result.find();
    const totalResults = allResults.length;

    const totalMarksSum = allResults.reduce((sum, result) => sum + result.totalMarks, 0);
    const scoreSum = allResults.reduce((sum, result) => sum + result.score, 0);
    const averageScore = totalMarksSum > 0 ? ((scoreSum / totalMarksSum) * 100).toFixed(2) : 0;

    // Performance data (results over time)
    const resultsByDate = allResults.reduce((acc, result) => {
      const date = new Date(result.createdAt).toLocaleDateString();
      acc[date] = (acc[date] || 0) + 1;
      return acc;
    }, {});

    const performanceData = {
      labels: Object.keys(resultsByDate),
      datasets: [
        {
          label: 'Exams Taken per Day',
          data: Object.values(resultsByDate),
          borderColor: '#00B4D8',
          backgroundColor: 'rgba(0, 180, 216, 0.2)',
          fill: true,
          tension: 0.4,
        },
      ],
    };

    // Exam type distribution
    const exams = await Exam.find();
    const examTypeDistribution = exams.reduce((acc, exam) => {
        acc[exam.category] = (acc[exam.category] || 0) + 1;
        return acc;
    }, {});

    const examTypeData = {
        labels: Object.keys(examTypeDistribution),
        datasets: [
            {
                data: Object.values(examTypeDistribution),
                backgroundColor: [
                    '#00B4D8',
                    '#39FF14',
                    '#FF2E92',
                    '#FFD700',
                    '#8A2BE2'
                  ],
                  borderColor: '#1A1A1A',
                  borderWidth: 2,
            }
        ]
    };

    res.json({
      stats: {
        activeStudents: totalStudents,
        ongoingExams: totalExams, // Simplified to total exams
        averageScore: averageScore,
        serverStatus: 'Optimal' // Dummy data
      },
      performanceData,
      examTypeData,
      aiInsights: [ // Dummy data for now
        { id: 1, exam: 'Physics 101', severity: 'High', message: 'High failure rate detected. Consider reviewing question difficulty.', type: 'warning' },
        { id: 2, exam: 'Math Basics', severity: 'Medium', message: 'Average score is dropping. May indicate a need for prerequisite review.', type: 'info' },
        { id: 3, exam: 'History Final', severity: 'Low', message: 'Excellent performance across the board. Well done!', type: 'success' },
      ]
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
};

exports.getResultsInsights = async (req, res) => {
  try {
    const [results, exams, students, admins] = await Promise.all([
      Result.find()
        .populate('userId', 'name email')
        .populate('examId', 'title category passingMarks totalMarks')
        .sort({ createdAt: -1 }),
      Exam.find().sort({ createdAt: -1 }),
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'admin' })
    ]);

    const totalResults = results.length;
    const publishedResults = results.filter((result) => result.declarationStatus !== 'pending');
    const averagePercentage = publishedResults.length > 0
      ? publishedResults.reduce((sum, result) => {
          const percentage = result.totalMarks > 0 ? (result.score / result.totalMarks) * 100 : 0;
          return sum + percentage;
        }, 0) / publishedResults.length
      : 0;

    const passCount = publishedResults.filter((result) => {
      const passingMarks = result.examId?.passingMarks ?? 0;
      return result.score >= passingMarks;
    }).length;

    const scoreDistribution = buildScoreBuckets(publishedResults);

    const examPerformanceMap = publishedResults.reduce((acc, result) => {
      const examId = result.examId?._id?.toString();
      const examTitle = result.examId?.title || 'Unknown Exam';

      if (!examId) return acc;

      if (!acc[examId]) {
        acc[examId] = {
          examId,
          examTitle,
          attempts: 0,
          totalPercentage: 0
        };
      }

      acc[examId].attempts += 1;
      acc[examId].totalPercentage += result.totalMarks > 0 ? (result.score / result.totalMarks) * 100 : 0;
      return acc;
    }, {});

    const examPerformance = Object.values(examPerformanceMap)
      .map((exam) => ({
        ...exam,
        averagePercentage: exam.attempts > 0 ? Number((exam.totalPercentage / exam.attempts).toFixed(1)) : 0
      }))
      .sort((a, b) => b.attempts - a.attempts)
      .slice(0, 5);

    const recentResults = results.slice(0, 8).map((result) => {
      const percentage = result.totalMarks > 0 ? (result.score / result.totalMarks) * 100 : 0;

      return {
        id: result._id,
        examId: result.examId?._id,
        studentName: result.userId?.name || 'Unknown Student',
        studentEmail: result.userId?.email || 'No email',
        examTitle: result.examId?.title || 'Unknown Exam',
        category: result.examId?.category || 'General',
        score: result.score,
        totalMarks: result.totalMarks,
        percentage: Number(percentage.toFixed(1)),
        declarationStatus: result.declarationStatus === 'pending' ? 'pending' : 'published',
        status: result.declarationStatus !== 'pending'
          ? (result.score >= (result.examId?.passingMarks ?? 0) ? 'Passed' : 'Failed')
          : 'Pending',
        submittedAt: result.createdAt
      };
    });

    const pendingResultsByExam = results.reduce((counts, result) => {
      if (result.declarationStatus === 'pending' && result.examId?._id) {
        const examId = result.examId._id.toString();
        counts[examId] = (counts[examId] || 0) + 1;
      }
      return counts;
    }, {});

    res.json({
      summary: {
        totalResults,
        pendingResults: results.filter((result) => result.declarationStatus === 'pending').length,
        publishedResults: publishedResults.length,
        totalExams: exams.length,
        totalStudents: students,
        totalAdmins: admins,
        averagePercentage: Number(averagePercentage.toFixed(1)),
        passPercentage: publishedResults.length > 0 ? Number(((passCount / publishedResults.length) * 100).toFixed(1)) : 0
      },
      charts: {
        scoreDistribution,
        examPerformance
      },
      releaseSchedules: exams
        .filter((exam) => pendingResultsByExam[exam._id.toString()])
        .map((exam) => ({
          examId: exam._id,
          examTitle: exam.title,
          pendingResults: pendingResultsByExam[exam._id.toString()],
          resultReleaseAt: exam.resultReleaseAt,
          resultReleasedAt: exam.resultReleasedAt
        })),
      recentResults
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
};

exports.scheduleExamResults = async (req, res) => {
  try {
    const { releaseAt } = req.body;
    const exam = await Exam.findById(req.params.examId);

    if (!exam) {
      return res.status(404).json({ message: 'Exam not found.' });
    }

    const pendingResults = await Result.countDocuments({
      examId: exam._id,
      declarationStatus: 'pending'
    });

    if (pendingResults === 0) {
      return res.status(409).json({ message: 'There are no pending results to schedule.' });
    }

    if (releaseAt === null || releaseAt === '') {
      exam.resultReleaseAt = null;
      exam.resultReleasedAt = null;
      await exam.save();
      return res.json({ message: 'Scheduled result release cancelled.', exam });
    }

    const releaseDate = new Date(releaseAt);
    if (!releaseAt || Number.isNaN(releaseDate.getTime())) {
      return res.status(400).json({ message: 'A valid result release date and time is required.' });
    }

    if (releaseDate <= new Date()) {
      return res.status(400).json({ message: 'Result release time must be in the future.' });
    }

    if (exam.scheduledEnd && releaseDate < exam.scheduledEnd) {
      return res.status(400).json({ message: 'Results cannot be released before the exam closes.' });
    }

    if (exam.scheduledStart && releaseDate < exam.scheduledStart) {
      return res.status(400).json({ message: 'Results cannot be released before the exam starts.' });
    }

    exam.resultReleaseAt = releaseDate;
    exam.resultReleasedAt = null;
    await exam.save();

    res.json({ message: 'Results scheduled successfully.', exam });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Failed to schedule result release.' });
  }
};

exports.publishResult = async (req, res) => {
  try {
    const result = await Result.findById(req.params.id)
      .populate('userId', 'name email')
      .populate('examId', 'title category passingMarks totalMarks resultReleaseAt resultReleasedAt');

    if (!result) {
      return res.status(404).json({ message: 'Result not found' });
    }

    if (result.declarationStatus !== 'pending') {
      return res.json(result);
    }

    if (result.examId?.resultReleaseAt && !result.examId.resultReleasedAt) {
      return res.status(409).json({
        message: 'This exam has a shared result release scheduled and cannot be published individually.'
      });
    }

    result.declarationStatus = 'published';
    result.publishedAt = new Date();
    await result.save();

    res.json(result);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
};

exports.getSettingsSummary = async (req, res) => {
  try {
    const [studentCount, adminCount, examCount, activeExamCount, resultCount, latestResult] = await Promise.all([
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'admin' }),
      Exam.countDocuments(),
      Exam.countDocuments({ isActive: true }),
      Result.countDocuments(),
      Result.findOne().sort({ createdAt: -1 }).select('createdAt')
    ]);

    const categoryAggregation = await Exam.aggregate([
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]);

    res.json({
      system: {
        environment: process.env.NODE_ENV || 'development',
        apiBaseUrl: process.env.CLIENT_URL || 'http://localhost:3000',
        serverStatus: 'Operational'
      },
      usage: {
        studentCount,
        adminCount,
        examCount,
        activeExamCount,
        resultCount,
        latestSubmissionAt: latestResult?.createdAt || null
      },
      categories: categoryAggregation.map((item) => ({
        name: item._id || 'Uncategorized',
        count: item.count
      })),
      defaults: {
        defaultExamDuration: 60,
        autoPublishResults: true,
        enableNegativeMarking: true,
        maintenanceMode: false
      }
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
};
