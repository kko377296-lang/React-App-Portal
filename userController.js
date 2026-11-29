const User = require('../models/User');
const Result = require('../models/Result');

const Exam = require('../models/Exam');
const Question = require('../models/Question');
const getStudentVisibleExamIds = require('../utils/studentExamVisibility');

const hidePendingResultDetails = (result) => {
    if (result.declarationStatus !== 'pending') {
        return result;
    }

    const safeResult = result.toObject ? result.toObject() : { ...result };
    safeResult.score = null;
    safeResult.responses = [];
    safeResult.publishedAt = null;
    return safeResult;
};

exports.deleteUser = async (req, res) => {
  try {
    const userId = req.params.id;

    // Delete the user
    const user = await User.findByIdAndDelete(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Delete associated results
    await Result.deleteMany({ userId });

    res.json({ message: 'User and associated data deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const users = await User.find().select('-password');

    const usersWithExamCount = await Promise.all(users.map(async (user) => {
      const examsTaken = await Result.countDocuments({ userId: user._id });
      return {
        ...user.toObject(),
        examsTaken,
      };
    }));

    res.json(usersWithExamCount);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getStudentDashboardData = async (req, res) => {
  try {
    const userId = req.user._id;
    const now = new Date();

    // Get user profile
    const user = await User.findById(userId).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Get all results for the user
    const results = await Result.find({ userId })
      .populate('examId', 'title category totalMarks resultReleaseAt')
      .sort({ createdAt: -1 });
    const publishedResults = results.filter((result) => result.declarationStatus !== 'pending');

    // Calculate stats
    const examsTaken = results.length;
    const averageScore = publishedResults.length > 0
      ? (
        publishedResults.reduce((acc, result) => {
          const totalMarks = Number(result.totalMarks || result.examId?.totalMarks || 0);
          return acc + (totalMarks > 0 ? (result.score / totalMarks) * 100 : 0);
        }, 0) / publishedResults.length
      ).toFixed(2)
      : 0;

    // Get upcoming exams, including scheduled exams that have not ended yet.
    const visibleExamIds = await getStudentVisibleExamIds();
    const allExams = await Exam.find({
      _id: { $in: visibleExamIds },
      isActive: true,
      $and: [
        { $or: [{ scheduledEnd: null }, { scheduledEnd: { $gt: now } }] },
        { $or: [{ resultReleaseAt: null }, { resultReleaseAt: { $gt: now } }] }
      ]
    }).sort({ scheduledStart: 1, createdAt: -1 });
    const takenExamIds = results.map(result => result.examId._id.toString());
    const upcomingExams = allExams
      .filter(exam => !takenExamIds.includes(exam._id.toString()))
      .map((exam) => {
        const scheduledStart = exam.scheduledStart ? new Date(exam.scheduledStart) : null;
        const scheduledEnd = exam.scheduledEnd ? new Date(exam.scheduledEnd) : null;
        let status = 'live';

        if (scheduledStart && scheduledStart > now) {
          status = 'scheduled';
        } else if (scheduledEnd && scheduledEnd <= now) {
          status = 'ended';
        } else if (exam.resultReleaseAt && new Date(exam.resultReleaseAt) <= now) {
          status = 'ended';
        }

        return {
          ...exam.toObject(),
          status
        };
      })
      .filter((exam) => exam.status !== 'ended')
      .sort((firstExam, secondExam) => {
        const firstStart = firstExam.scheduledStart ? new Date(firstExam.scheduledStart).getTime() : 0;
        const secondStart = secondExam.scheduledStart ? new Date(secondExam.scheduledStart).getTime() : 0;

        if (firstExam.status !== secondExam.status) {
          return firstExam.status === 'live' ? -1 : 1;
        }

        if (firstStart !== secondStart) {
          return firstStart - secondStart;
        }

        return new Date(secondExam.createdAt || 0) - new Date(firstExam.createdAt || 0);
      });

    // Get recent results
    const recentResults = results.slice(0, 5).map(hidePendingResultDetails);

    // Calculate streak based on consecutive submission dates.
    const uniqueResultDates = Array.from(new Set(
      results.map((result) => new Date(result.createdAt).toISOString().slice(0, 10))
    )).sort((firstDate, secondDate) => new Date(secondDate) - new Date(firstDate));

    let streak = 0;
    let cursor = new Date();
    cursor.setHours(0, 0, 0, 0);

    for (const resultDate of uniqueResultDates) {
      const currentDateKey = cursor.toISOString().slice(0, 10);
      const previousDateKey = new Date(cursor.getTime() - (24 * 60 * 60 * 1000)).toISOString().slice(0, 10);

      if (resultDate === currentDateKey) {
        streak += 1;
      } else if (resultDate === previousDateKey && streak > 0) {
        cursor = new Date(cursor.getTime() - (24 * 60 * 60 * 1000));
        streak += 1;
      } else if (resultDate === previousDateKey && streak === 0) {
        cursor = new Date(cursor.getTime() - (24 * 60 * 60 * 1000));
        streak += 1;
      } else if (resultDate !== currentDateKey && streak === 0) {
        break;
      } else {
        break;
      }
    }

    // Calculate rank by average percentage among students with at least one result.
    const [studentUsers, allResults] = await Promise.all([
      User.find({ role: 'student' }).select('_id'),
      Result.find({
        $or: [
          { declarationStatus: { $exists: false } },
          { declarationStatus: 'published' }
        ]
      }).populate('examId', 'totalMarks')
    ]);

    const userAverageMap = studentUsers
      .map((student) => {
        const studentResults = allResults.filter((result) => result.userId.toString() === student._id.toString());

        if (studentResults.length === 0) {
          return null;
        }

        const averagePercentage = studentResults.reduce((acc, result) => {
          const totalMarks = Number(result.totalMarks || result.examId?.totalMarks || 0);
          return acc + (totalMarks > 0 ? (result.score / totalMarks) * 100 : 0);
        }, 0) / studentResults.length;

        return {
          userId: student._id.toString(),
          averagePercentage
        };
      })
      .filter(Boolean)
      .sort((firstStudent, secondStudent) => secondStudent.averagePercentage - firstStudent.averagePercentage);

    const rankIndex = userAverageMap.findIndex((entry) => entry.userId === userId.toString());
    const rank = rankIndex >= 0 ? rankIndex + 1 : 0;

    // Get performance data
    const performanceData = {
      labels: publishedResults.map(r => new Date(r.createdAt).toLocaleDateString()).reverse(),
      datasets: [
        {
          label: 'Your Score Trend',
          data: publishedResults.map(r => r.score).reverse(),
          borderColor: '#00B4D8',
          backgroundColor: 'rgba(0, 180, 216, 0.1)',
          borderWidth: 3,
          tension: 0.4,
          fill: true,
          pointBackgroundColor: '#00B4D8',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointRadius: 6,
        },
      ],
    };

    // Get skill distribution data
    const skillDistribution = publishedResults.reduce((acc, result) => {
      const category = result.examId.category;
      if (!acc[category]) {
        acc[category] = { totalScore: 0, count: 0 };
      }
      acc[category].totalScore += result.score;
      acc[category].count++;
      return acc;
    }, {});

    const skillDistributionData = {
      labels: Object.keys(skillDistribution),
      datasets: [
        {
          data: Object.values(skillDistribution).map(skill => (skill.totalScore / skill.count).toFixed(2)),
          backgroundColor: [
            '#00B4D8',
            '#39FF14',
            '#FF2E92',
            '#FFD700',
            '#8A2BE2'
          ],
          borderColor: '#1A1A1A',
          borderWidth: 2,
        },
      ],
    };

    res.json({
      studentData: {
        name: user.name,
        examsTaken,
        averageScore,
        rank,
        streak,
      },
      upcomingExams,
      recentResults,
      performanceData,
      skillDistributionData,
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const userId = req.user._id;

    const user = await User.findById(userId).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const results = await Result.find({ userId })
      .populate('examId', 'title totalMarks passingMarks resultReleaseAt')
      .sort({ createdAt: -1 });

    res.json({ user, results: results.map(hidePendingResultDetails) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateProfile = async (req, res) => {
    try {
        const userId = req.user._id;
        const { name, email, phone, dateOfBirth } = req.body;

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        if (email && email !== user.email) {
            const existingUser = await User.findOne({ email, _id: { $ne: userId } });
            if (existingUser) {
                return res.status(400).json({ message: 'Email is already in use by another account' });
            }
        }

        user.name = name || user.name;
        user.email = email || user.email;
        user.phone = phone || user.phone;
        user.dateOfBirth = dateOfBirth || user.dateOfBirth;

        if (req.file) {
            // Replace backslashes with forward slashes for URL compatibility
            const filePath = req.file.path.replace(/\\/g, "/");
            user.profilePicture = filePath;
        }

        const updatedUser = await user.save();

        const results = await Result.find({ userId })
            .populate('examId', 'title totalMarks passingMarks')
            .sort({ createdAt: -1 });

        res.json({
            user: {
                _id: updatedUser._id,
                studentId: updatedUser.studentId,
                name: updatedUser.name,
                email: updatedUser.email,
                role: updatedUser.role,
                profilePicture: updatedUser.profilePicture,
                phone: updatedUser.phone,
                dateOfBirth: updatedUser.dateOfBirth
            },
            results
        });
    } catch (error) {
        console.error('Error updating profile:', error);
        res.status(500).json({ message: error.message });
    }
};
