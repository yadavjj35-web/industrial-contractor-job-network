const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const schema = new mongoose.Schema({
  ownerName: { type: String, required: true, trim: true },
  centerName: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, trim: true, unique: true, index: true },
  whatsapp: { type: String, default: "", trim: true },
  address: { type: String, default: "", trim: true },
  referralCode: { type: String, required: true, unique: true, trim: true, uppercase: true, index: true },
  password: { type: String, required: true, select: false },
  commissionPerJoining: { type: Number, default: 0, min: 0 },
  isActive: { type: Boolean, default: true },
  notes: { type: String, default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
  lastLoginAt: { type: Date, default: null }
}, { timestamps: true });

schema.pre("save", async function(next) {
  if (!this.isModified("password")) return next();
  try {
    this.password = await bcrypt.hash(this.password, 10);
    next();
  } catch (err) { next(err); }
});

schema.methods.comparePassword = function(password) {
  return bcrypt.compare(password, this.password);
};

module.exports = mongoose.model("JanSevaKendra", schema);
