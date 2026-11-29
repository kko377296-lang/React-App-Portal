const roleCheck = (roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access denied. You have the role '${req.user.role}', but this action requires one of the following roles: '${roles.join(', ')}'.`
      });
    }
    next();
  };
};

module.exports = roleCheck; // Export the function directly
