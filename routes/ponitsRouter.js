import express from "express";
import {
  getAllPoints,
  searchUserPoints,
  modifyPoints,
  claimPoints,
  modifyUserPoints,
  getTodayPoints,
} from "../controllers/pointsController.js";
import { authenticate, authorizeAdmin, authorizeAdminorManager } from "../middleware/autheticate.js";
import { buySlot, getAllUserSlots, getSlots, getUserSlots, initSlot, updateSlot } from "../controllers/tokenSlotController.js";

const router = express.Router();

// Route to get all users and their points
router.get("/points", getAllPoints);

// Route to search for users
router.get("/points/search", searchUserPoints);

// Route to grant/remove points for specific users
router.put("/points/modify", modifyPoints);
router.put("/points/usermodify", authenticate, authorizeAdminorManager, modifyUserPoints);

// Route for users to claim points (once per day)
router.post("/points/claim", authenticate,  claimPoints);
router.get("/points/claim/:currentBalance", authenticate,  getTodayPoints);

// token slots routes

router.post("/init-slots/:userId", initSlot);
router.get("/slots/:userId", getSlots);
router.get("/slots", authenticate, getUserSlots);
router.get("/allslots", authenticate, getAllUserSlots);
router.put("/updateslot", updateSlot);
router.put("/buyslot", buySlot);

export default router;
