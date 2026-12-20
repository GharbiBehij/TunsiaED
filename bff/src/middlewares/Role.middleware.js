export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { isAdmin, isInstructor, isStudent, instructorStatus } = req.user;
    const viaAdmin = allowedRoles.includes('admin') && isAdmin === true;
    const viaStudent = allowedRoles.includes('student') && isStudent === true;
    const viaInstructor = allowedRoles.includes('instructor') && isInstructor === true;

    if (!viaAdmin && !viaStudent && !viaInstructor) {
      return res.status(403).json({ error: 'Forbidden - Insufficient permissions' });
    }
    // Instructor access requires admin approval (audit #5).
    if (!viaAdmin && !viaStudent && instructorStatus !== 'approved') {
      return res.status(403).json({ error: 'Instructor account not approved' });
    }
    next();
  };
};
