const router = require("express").Router();
const jwt = require("jsonwebtoken");
const JanSevaKendra = require("../models/JanSevaKendra");
const JanSevaKendraCommission = require("../models/JanSevaKendraCommission");
const Job = require("../models/JobRequirement");
const PublicWorkerRequest = require("../models/PublicWorkerRequest");
const MonthlyRewardVerification = require("../models/MonthlyRewardVerification");
const auth = require("../middleware/janSevaAuthMiddleware");

// Partner login
router.post("/login", async (req, res) => {
  try {
    const mobile = String(req.body.mobile || "").replace(/\D/g, "");
    const password = String(req.body.password || "");
    const center = await JanSevaKendra.findOne({ mobile }).select("+password");
    if (!center || !(await center.comparePassword(password))) {
      return res.status(401).json({ success: false, message: "Invalid mobile or password" });
    }
    if (!center.isActive) return res.status(403).json({ success: false, message: "Center account is inactive" });
    const token = jwt.sign(
      { role: "janseva", janSevaKendraId: center._id },
      process.env.JWT_SECRET,
      { expiresIn: "30d" }
    );
    center.lastLoginAt = new Date();
    await center.save();
    return res.json({
      success: true, token,
      center: {
        id: center._id, ownerName: center.ownerName, centerName: center.centerName,
        mobile: center.mobile, whatsapp: center.whatsapp, address: center.address,
        referralCode: center.referralCode, commissionPerJoining: center.commissionPerJoining
      }
    });
  } catch (err) {
    console.error("JANSEVA LOGIN ERROR", err);
    return res.status(500).json({ success: false, message: "Login failed" });
  }
});

// Partner profile
router.get("/me", auth, async (req, res) => {
  const c = req.janSevaKendra;
  res.json({ success: true, center: {
    id: c._id, ownerName: c.ownerName, centerName: c.centerName, mobile: c.mobile,
    whatsapp: c.whatsapp, address: c.address, referralCode: c.referralCode,
    commissionPerJoining: c.commissionPerJoining
  }});
});

// Job search - same live job collection as existing public job search
router.get("/jobs", auth, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const filter = { status: { $in: ["Active", "Partially Filled"] }, isClosedByAdmin: { $ne: true } };
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ jobTitle: rx }, { companyName: rx }, { companyLocation: rx }, { trade: rx }, { qualification: rx }];
    }
    const jobs = await Job.find(filter)
      .populate("contractorId", "contractorName")
      .sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, jobs });
  } catch (err) {
    console.error("JANSEVA JOB SEARCH ERROR", err);
    res.status(500).json({ success: false, message: "Unable to search jobs" });
  }
});

// Partner applications
router.get("/applications", auth, async (req, res) => {
  try {
    const requests = await PublicWorkerRequest.find({ janSevaKendraId: req.janSevaKendraId })
      .populate("jobId", "jobTitle companyName companyLocation")
      .sort({ createdAt: -1 }).limit(500);
    res.json({ success: true, requests });
  } catch (err) {
    console.error("JANSEVA APPLICATIONS ERROR", err);
    res.status(500).json({ success: false, message: "Unable to load applications" });
  }
});

// Partner commission statement
router.get("/commissions", auth, async (req, res) => {
  try {
    // A commission is visible to the partner only after the receiving
    // contractor's Razorpay payment has been verified as Paid.
    const paidRewardRows = await MonthlyRewardVerification.find({ paymentStatus: "Paid" }).select("referralId").lean();
    const paidReferralIds = paidRewardRows.map(row => row.referralId);

    const commissions = await JanSevaKendraCommission.find({
      janSevaKendraId: req.janSevaKendraId,
      referralId: { $in: paidReferralIds }
    })
      .populate("jobId", "jobTitle companyName")
      .sort({ createdAt: -1 });
    const summary = {
      pending: 0, approved: 0, paid: 0, total: 0
    };
    for (const item of commissions) {
      summary.total += Number(item.amount || 0);
      if (item.status === "Pending") summary.pending += Number(item.amount || 0);
      if (item.status === "Approved") summary.approved += Number(item.amount || 0);
      if (item.status === "Paid") summary.paid += Number(item.amount || 0);
    }
    res.json({ success: true, summary, commissions });
  } catch (err) {
    console.error("JANSEVA COMMISSION ERROR", err);
    res.status(500).json({ success: false, message: "Unable to load commission statement" });
  }
});

module.exports = router;
