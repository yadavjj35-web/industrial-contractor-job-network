const router = require("express").Router();

const Referral = require("../models/Referral");
const JanSevaKendra = require("../models/JanSevaKendra");
const JanSevaKendraCommission = require("../models/JanSevaKendraCommission");
const Job = require("../models/JobRequirement");

const auth = require("../middleware/authMiddleware");
const limit = require("../middleware/subscriptionMiddleware");
const increaseUsage = require("../utils/usage");


/* =========================================
   NOTIFICATION ROUTES
========================================= */

const notificationRoutes =
  require("./notificationRoutes");
const monthlyRewardRoutes =
  require("./monthlyRewardRoutes");

const normalize = v =>
  String(v || "")
    .replace(/\D/g, "")
    .slice(-10);


/* =========================================
   STATUS TRANSITIONS
========================================= */

/* =========================================
   STATUS TRANSITIONS
========================================= */

const transitions = {

  New: [
    "Accepted",
    "Rejected"
  ],

  Accepted: [
    "Joined",
    "Rejected"
  ],

  Joined: [],

  Rejected: []

};

/* =========================================================
   CREATE REFERRAL
========================================================= */

router.post(

  "/",

  auth,

  limit("referrals"),

  async (req, res) => {

    try {

      const b = req.body;

      const mobile =
        normalize(b.workerMobile);


      /* =====================================
         VALIDATION
      ===================================== */

      if (

        !b.workerName ||

        !/^\d{10}$/.test(mobile) ||

        !b.jobId

      ) {

        return res.status(400).json({

          success: false,

          message:
            "Worker name, valid mobile and job are required"

        });

      }


      /* =====================================
         GET JOB
      ===================================== */

      const job =
        await Job.findById(b.jobId);


      if (

        !job ||

        job.status === "Closed" ||

        job.isClosedByAdmin === true ||

        job.workersFilled >=
          job.workersRequired

      ) {

        return res.status(400).json({

          success: false,

          message:
            "Job is not available"

        });

      }


      /* =====================================
         OWN JOB CHECK
      ===================================== */

      if (

        String(job.contractorId) ===
        String(req.contractorId)

      ) {

        return res.status(400).json({

          success: false,

          message:
            "You cannot refer to your own job"

        });

      }


      /* =====================================
         DUPLICATE REFERRAL CHECK
      ===================================== */

      const exists =
        await Referral.findOne({

          workerMobile:
            mobile,

          jobId:
            job._id,

          referredBy:
            req.contractorId,

          status:
            {
              $ne:
                "Rejected"
            }

        });


      if (exists) {

        return res.status(409).json({

          success: false,

          message:
            "This worker is already referred to this job"

        });

      }


      /* =====================================
         CREATE REFERRAL
      ===================================== */

      const referral =
        await Referral.create({

          ...b,

          workerMobile:
            mobile,

          jobId:
            job._id,

          referredBy:
            req.contractorId,

          referredTo:
            job.contractorId,


          skills:

            Array.isArray(b.skills)

              ? b.skills

              : String(b.skills || "")

                  .split(",")

                  .map(
                    x => x.trim()
                  )

                  .filter(Boolean)

        });


      /* =====================================
         SAVE NOTIFICATION
         + SEND FCM PUSH
      ===================================== */

      await notificationRoutes.createNotification(

  job.contractorId,

  "New Worker Referral",

  `Worker: ${b.workerName} | Mobile: ${mobile} | Job: ${job.jobTitle}`,

  "Referral",

  referral._id,

  mobile

);


      /* =====================================
         INCREASE USAGE
      ===================================== */

      await increaseUsage(req);


      /* =====================================
         RESPONSE
      ===================================== */

      res.status(201).json({

        success: true,

        referral

      });

    }

    catch (error) {

      console.error(
        "CREATE REFERRAL ERROR:",
        error
      );


      res.status(500).json({

        success: false,

        message:
          "Referral failed"

      });

    }

  }

);


/* =========================================================
   SENT REFERRALS
========================================================= */

router.get(

  "/sent",

  auth,

  async (req, res) => {

    try {

      const referrals =
        await Referral.find({

          referredBy:
            req.contractorId

        })

        .populate(

          "jobId",

          "jobTitle companyName"

        )

        .populate(

          "referredTo",

          "contractorName mobile"

        )

        .sort({

          createdAt:
            -1

        });


      res.json({

        success: true,

        referrals

      });

    }

    catch (error) {

      console.error(
        "SENT REFERRALS ERROR:",
        error
      );


      res.status(500).json({

        success: false,

        message:
          "Unable to load referrals"

      });

    }

  }

);


/* =========================================================
   RECEIVED REFERRALS
========================================================= */

router.get(

  "/received",

  auth,

  async (req, res) => {

    try {

      const referrals =
        await Referral.find({

          referredTo:
            req.contractorId

        })

        .populate(

          "jobId",

          "jobTitle companyName"

        )

        .populate(

          "referredBy",

          "contractorName mobile"

        )

        .sort({

          createdAt:
            -1

        });


      res.json({

        success: true,

        referrals

      });

    }

    catch (error) {

      console.error(
        "RECEIVED REFERRALS ERROR:",
        error
      );


      res.status(500).json({

        success: false,

        message:
          "Unable to load referrals"

      });

    }

  }

);


/* =========================================================
   UPDATE REFERRAL STATUS
========================================================= */

router.patch(

  "/:id/status",

  auth,

  async (req, res) => {

    try {

      const referral =
        await Referral.findById(
          req.params.id
        );


      if (!referral) {

        return res.status(404).json({

          success: false,

          message:
            "Referral not found"

        });

      }


      /* =====================================
         ONLY RECEIVING CONTRACTOR
      ===================================== */

      if (

        String(referral.referredTo) !==
        String(req.contractorId)

      ) {

        return res.status(403).json({

          success: false,

          message:
            "Only receiving contractor can update status"

        });

      }


      const status =
        req.body.status;


      /* =====================================
         VALID STATUS TRANSITION
      ===================================== */

      if (

        !transitions[
          referral.status
        ]

        ||

        !transitions[
          referral.status
        ].includes(status)

      ) {

        return res.status(400).json({

          success: false,

          message:

            `Cannot change ${referral.status} to ${status}`

        });

      }


      /* =====================================
         JOINED = INCREASE WORKER COUNT
      ===================================== */

      if (

        status === "Joined" &&

        !referral.joinedCounted

      ) {

        const job =
          await Job.findById(
            referral.jobId
          );


        if (

          !job ||

          job.status === "Closed" ||

          job.isClosedByAdmin === true ||

          job.workersFilled >=
            job.workersRequired

        ) {

          return res.status(400).json({

            success: false,

            message:
              "No vacancy remaining"

          });

        }


        job.workersFilled += 1;


        /* =====================================
           AUTO PARTIALLY FILLED / CLOSED
        ===================================== */

        if (

          job.workersFilled >=
          job.workersRequired

        ) {

          job.status =
            "Closed";

        }

        else {

          job.status =
            "Partially Filled";

        }


        await job.save();


        referral.joinedCounted =
          true;

      }


      /* =====================================
         UPDATE REFERRAL
      ===================================== */

      /* =====================================
   UPDATE REFERRAL STATUS
===================================== */

referral.status =
  status;


/* =====================================
   JOINED DATE
===================================== */

if (
  status === "Joined"
) {

  /*
   * Joined पहली बार होने पर ही
   * joining date save होगी.
   */

  if (!referral.joinedAt) {

    referral.joinedAt =
      new Date();

  }

}


/* =====================================
   NOTES
===================================== */

if (
  req.body.notes !== undefined
) {

  referral.notes =
    req.body.notes;

}


      await referral.save();
/* =====================================================
   MONTHLY WORKER REWARD
   JOINED → CREATE MONTHLY REWARD RECORD
===================================================== */

if (status === "Joined") {

  // Jan Seva Kendra commission is handled in its own ledger.
  if (referral.source === "JanSevaKendra" && referral.janSevaKendraId) {
    try {
      const center = await JanSevaKendra.findById(referral.janSevaKendraId);
      if (center && Number(center.commissionPerJoining || 0) > 0) {
        await JanSevaKendraCommission.updateOne(
          { referralId: referral._id },
          {
            $setOnInsert: {
              janSevaKendraId: center._id,
              referralId: referral._id,
              publicRequestId: referral.publicRequestId || null,
              jobId: referral.jobId,
              workerName: referral.workerName || "",
              workerMobile: referral.workerMobile || "",
              referralCode: referral.referralCode || center.referralCode,
              amount: Number(center.commissionPerJoining),
              status: "Pending"
            }
          },
          { upsert: true }
        );
      }
    } catch (commissionError) {
      console.error("JANSEVA COMMISSION CREATE ERROR:", commissionError);
    }
  } else {
    try {
      await monthlyRewardRoutes.createRecordForReferral(referral);
    } catch (rewardError) {
      console.error("MONTHLY REWARD RECORD CREATION ERROR:", rewardError);
    }
  }

}
/* =====================================================
   PUBLIC WORKER STATUS SYNC
===================================================== */

if (
  ["Public", "JanSevaKendra"].includes(referral.source) &&
  referral.publicRequestId
) {

  const PublicWorkerRequest =
    require("../models/PublicWorkerRequest");


  const publicRequest =
    await PublicWorkerRequest.findById(
      referral.publicRequestId
    );


  if (publicRequest) {

    if (status === "Accepted") {

      publicRequest.status =
        "Accepted";

      publicRequest.contractorStatus =
        "Accepted";

      publicRequest.contractorNote =
        req.body.notes || "";

      publicRequest.contractorRespondedAt =
        new Date();

    }


    else if (
      status === "Rejected"
    ) {

      publicRequest.status =
        "Rejected";

      publicRequest.contractorStatus =
        "Rejected";

      publicRequest.contractorNote =
        req.body.notes || "";

      publicRequest.contractorRespondedAt =
        new Date();

    }


    await publicRequest.save();

  }

}

      /* =====================================
         SAVE NOTIFICATION
         + SEND FCM PUSH

         Notification goes to
         contractor who referred worker
      ===================================== */

      /* =====================================
   NOTIFY REFERRING CONTRACTOR
   Public referral mein referredBy null hai
===================================== */

if (referral.referredBy) {

  await notificationRoutes.createNotification(

    referral.referredBy,

    "Referral Status Updated",

    `Worker ${referral.workerName} status changed to ${status}`,

    "Referral",

    referral._id

  );

}


      res.json({

        success: true,

        referral

      });

    }

    catch (error) {

      console.error(
        "UPDATE REFERRAL STATUS ERROR:",
        error
      );


      res.status(500).json({

        success: false,

        message:
          "Unable to update referral status"

      });

    }

  }

);


/* =========================================================
   EXPORT
========================================================= */

module.exports =
  router;
