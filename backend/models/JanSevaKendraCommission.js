const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  janSevaKendraId: { type: mongoose.Schema.Types.ObjectId, ref: "JanSevaKendra", required: true, index: true },
  referralId: { type: mongoose.Schema.Types.ObjectId, ref: "Referral", required: true, unique: true, index: true },
  publicRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "PublicWorkerRequest", default: null },
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: "JobRequirement", required: true },
  workerName: { type: String, default: "" },
  workerMobile: { type: String, default: "" },
  referralCode: { type: String, required: true, uppercase: true },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["Pending", "Approved", "Paid", "Rejected"], default: "Pending", index: true },
  approvedAt: { type: Date, default: null },
  paidAt: { type: Date, default: null },
  paymentReference: { type: String, default: "" },
  adminNote: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model("JanSevaKendraCommission", schema);
