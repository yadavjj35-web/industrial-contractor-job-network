const jwt = require("jsonwebtoken");
const JanSevaKendra = require("../models/JanSevaKendra");

module.exports = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ success: false, message: "Jan Seva Kendra login required" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "janseva" || !decoded.janSevaKendraId) {
      return res.status(403).json({ success: false, message: "Jan Seva Kendra access required" });
    }

    const center = await JanSevaKendra.findById(decoded.janSevaKendraId);
    if (!center || !center.isActive) {
      return res.status(403).json({ success: false, message: "Center account is inactive or unavailable" });
    }

    req.janSevaKendra = center;
    req.janSevaKendraId = center._id;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: "Invalid or expired Jan Seva Kendra token" });
  }
};
