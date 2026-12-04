const router = require("express").Router();
const crypto = require("crypto");
const JanSevaKendra = require("../models/JanSevaKendra");
const JanSevaKendraCommission = require("../models/JanSevaKendraCommission");
const PublicWorkerRequest = require("../models/PublicWorkerRequest");
const Referral = require("../models/Referral");
const MonthlyRewardVerification = require("../models/MonthlyRewardVerification");
const adminAuth = require("../middleware/adminMiddleware");

function cleanCode(value) {
  return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

// Create center with admin-selected/manual referral ID and initial password
router.post("/", adminAuth, async (req, res) => {
  try {
    const b = req.body || {};
    const ownerName = String(b.ownerName || "").trim();
    const centerName = String(b.centerName || "").trim();
    const mobile = String(b.mobile || "").replace(/\D/g, "");
    const referralCode = cleanCode(b.referralCode);
    const password = String(b.password || "");
    const commissionPerJoining = Number(b.commissionPerJoining || 0);

    if (!ownerName || !centerName || !/^\d{10}$/.test(mobile) || !referralCode || password.length < 6) {
      return res.status(400).json({ success: false, message: "Owner, center, valid 10-digit mobile, referral ID and password (minimum 6 characters) are required" });
    }
    if (!Number.isFinite(commissionPerJoining) || commissionPerJoining < 0) {
      return res.status(400).json({ success: false, message: "Invalid commission amount" });
    }
    const exists = await JanSevaKendra.findOne({ $or: [{ mobile }, { referralCode }] });
    if (exists) return res.status(409).json({ success: false, message: "Mobile or Referral ID already exists" });

    const center = await JanSevaKendra.create({
      ownerName, centerName, mobile, referralCode, password,
      whatsapp: String(b.whatsapp || "").replace(/\D/g, ""),
      address: String(b.address || "").trim(),
      commissionPerJoining,
      notes: String(b.notes || "").trim(),
      createdBy: req.admin._id
    });
    const out = center.toObject();
    delete out.password;
    res.status(201).json({ success: true, center: out });
  } catch (err) {
    console.error("ADMIN CREATE JANSEVA ERROR", err);
    res.status(500).json({ success: false, message: err.code === 11000 ? "Mobile or Referral ID already exists" : "Unable to create center" });
  }
});

// List centers with application / joined / commission counts
router.get("/", adminAuth, async (req, res) => {
  try {
    const centers = await JanSevaKendra.find().select("-password").sort({ createdAt: -1 }).lean();
    const ids = centers.map(c => c._id);
    const paidRewardRows = await MonthlyRewardVerification.find({ paymentStatus: "Paid" }).select("referralId").lean();
    const paidReferralIds = paidRewardRows.map(row => row.referralId);
    const [appCounts, commissionCounts] = await Promise.all([
      PublicWorkerRequest.aggregate([
        { $match: { janSevaKendraId: { $in: ids } } },
        { $group: { _id: "$janSevaKendraId", total: { $sum: 1 }, joined: { $sum: { $cond: [{ $eq: ["$status", "Accepted"] }, 1, 0] } } } }
      ]),
      JanSevaKendraCommission.aggregate([
        { $match: { janSevaKendraId: { $in: ids }, referralId: { $in: paidReferralIds } } },
        { $group: { _id: "$janSevaKendraId", total: { $sum: 1 }, pending: { $sum: { $cond: [{ $eq: ["$status", "Pending"] }, "$amount", 0] } }, paid: { $sum: { $cond: [{ $eq: ["$status", "Paid"] }, "$amount", 0] } } } }
      ])
    ]);
    const aMap = new Map(appCounts.map(x => [String(x._id), x]));
    const cMap = new Map(commissionCounts.map(x => [String(x._id), x]));
    res.json({ success: true, centers: centers.map(c => ({
      ...c, applicationStats: aMap.get(String(c._id)) || { total: 0, joined: 0 },
      commissionStats: cMap.get(String(c._id)) || { total: 0, pending: 0, paid: 0 }
    })) });
  } catch (err) {
    console.error("ADMIN LIST JANSEVA ERROR", err);
    res.status(500).json({ success: false, message: "Unable to load centers" });
  }
});

// Edit rate / contact / active status / password
router.patch("/:id", adminAuth, async (req, res) => {
  try {
    const allowed = ["ownerName", "centerName", "whatsapp", "address", "commissionPerJoining", "isActive", "notes"];
    const update = {};
    for (const key of allowed) if (req.body[key] !== undefined) update[key] = req.body[key];
    if (update.commissionPerJoining !== undefined && (!Number.isFinite(Number(update.commissionPerJoining)) || Number(update.commissionPerJoining) < 0)) {
      return res.status(400).json({ success: false, message: "Invalid commission amount" });
    }
    if (req.body.password !== undefined) {
      const password = String(req.body.password);
      if (password.length < 6) return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
      const center = await JanSevaKendra.findById(req.params.id).select("+password");
      if (!center) return res.status(404).json({ success: false, message: "Center not found" });
      Object.assign(center, update);
      center.password = password;
      await center.save();
      const out = center.toObject(); delete out.password;
      return res.json({ success: true, center: out });
    }
    const center = await JanSevaKendra.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true }).select("-password");
    if (!center) return res.status(404).json({ success: false, message: "Center not found" });
    res.json({ success: true, center });
  } catch (err) {
    console.error("ADMIN UPDATE JANSEVA ERROR", err);
    res.status(500).json({ success: false, message: "Unable to update center" });
  }
});

// Center-wise applications and referral records
router.get("/:id/applications", adminAuth, async (req, res) => {
  try {
    const center = await JanSevaKendra.findById(req.params.id).select("ownerName centerName referralCode");
    if (!center) return res.status(404).json({ success: false, message: "Center not found" });
    const requests = await PublicWorkerRequest.find({ janSevaKendraId: center._id })
      .populate("jobId", "jobTitle companyName companyLocation")
      .populate("contractorId", "contractorName mobile")
      .sort({ createdAt: -1 });
    res.json({ success: true, center, requests });
  } catch (err) {
    res.status(500).json({ success: false, message: "Unable to load center applications" });
  }
});

// Commission ledger
router.get("/commissions/list", adminAuth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.centerId) filter.janSevaKendraId = req.query.centerId;
    if (req.query.status) filter.status = req.query.status;

    // Hide any legacy/pre-payment ledger rows until contractor payment is verified.
    const paidRewardRows = await MonthlyRewardVerification.find({ paymentStatus: "Paid" }).select("referralId").lean();
    filter.referralId = { $in: paidRewardRows.map(row => row.referralId) };

    const commissions = await JanSevaKendraCommission.find(filter)
      .populate("janSevaKendraId", "ownerName centerName mobile referralCode")
      .populate("jobId", "jobTitle companyName")
      .sort({ createdAt: -1 });
    res.json({ success: true, commissions });
  } catch (err) {
    res.status(500).json({ success: false, message: "Unable to load commissions" });
  }
});

// Approve or reject commission. Payment marking is separate and explicit.
router.patch("/commissions/:id/status", adminAuth, async (req, res) => {
  try {
    const status = String(req.body.status || "");
    if (!["Approved", "Rejected"].includes(status)) return res.status(400).json({ success: false, message: "Status must be Approved or Rejected" });
    const item = await JanSevaKendraCommission.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: "Commission not found" });
    if (item.status === "Paid") return res.status(400).json({ success: false, message: "Paid commission cannot be changed" });
    item.status = status;
    item.approvedAt = status === "Approved" ? new Date() : null;
    item.adminNote = String(req.body.adminNote || item.adminNote || "");
    await item.save();
    res.json({ success: true, commission: item });
  } catch (err) {
    res.status(500).json({ success: false, message: "Unable to update commission" });
  }
});

router.patch("/commissions/:id/paid", adminAuth, async (req, res) => {
  try {
    const item = await JanSevaKendraCommission.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: "Commission not found" });
    if (item.status !== "Approved") return res.status(400).json({ success: false, message: "Only approved commission can be marked paid" });
    item.status = "Paid";
    item.paidAt = new Date();
    item.paymentReference = String(req.body.paymentReference || "").trim();
    item.adminNote = String(req.body.adminNote || item.adminNote || "");
    await item.save();
    res.json({ success: true, commission: item });
  } catch (err) {
    res.status(500).json({ success: false, message: "Unable to mark commission paid" });
  }
});

module.exports = router;
