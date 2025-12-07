import express from "express";

// import asyncHandler from '../utils/asyncHandler';
import {
  createUserProfile,
  deleteUserProfile,
  getAllUsers,
  getUserProfile,
  loginUser,
  logoutUser,
  updateUserProfile,
  editUserImage,
  // checkNicknameExists,
  getReferralList,
  getTotalUsers,
  checkEmailExists,
  checkTelegramExists,
  getAllManagers,
  getAllManagersReferrals,
  getManagersReferral,
  searchUserByNameAndPhone,
  searchUserByNameAndPhoneAndEmail,
  resetPassword,
  getReferralListByAdmin,
  getAllNotVerifiedUsers,
  approveUserProfile,
  unlockAdminAccess,
  checkUnlockAdminAccess,
  getActiveReferral,
  getLiveReferral,
  submitFinancialSurvey,
  getSurveyStatus,
} from "../controllers/userController.js";
import multer from 'multer';

const storage = multer.memoryStorage();
const upload = multer({ storage });
import { authenticate, authorizeAdmin, authorizeAdminorManager } from "../middleware/autheticate.js";
const router = express.Router();

router.post("/users", createUserProfile); // Register new user
router.post("/userscreated",authenticate, authorizeAdminorManager, createUserProfile); // Register new user
router.get("/usersurvey", authenticate, getSurveyStatus); //  user

router.get("/check-email/:email", checkEmailExists);
router.post("/check-nameandphone", searchUserByNameAndPhone);
router.post("/check-nameandphoneandemail", searchUserByNameAndPhoneAndEmail);
router.post("/resetpassword", resetPassword);
router.get("/check-telegram/:telegramId", checkTelegramExists);
router.get("/users", authenticate, authorizeAdminorManager, getAllUsers); // Get all users
router.get("/users/isverified", authenticate, authorizeAdminorManager, getAllNotVerifiedUsers); // Get all users
router.get("/managers", authenticate, getAllManagers); // Get all users
router.post("/admin/unlock", authenticate, authorizeAdminorManager, unlockAdminAccess);
router.get("/admin/checkunlock", authenticate, authorizeAdminorManager, checkUnlockAdminAccess);
router.get("/managersref", authenticate, getAllManagersReferrals); // Get all users
router.get("/managerref", authenticate, getManagersReferral); // Get all users
router.get("/activeref", authenticate, getActiveReferral); // Get all users
router.get("/liveref", authenticate, getLiveReferral); // Get all users
router.get("/totalUsers", authenticate, authorizeAdminorManager, getTotalUsers); // Get all users
router.get("/users/:email", authenticate, getUserProfile); // Get user by nickname
router.put("/users/:email", authenticate, authorizeAdminorManager, updateUserProfile); // Update user profile
router.put("/users/approve/:email", authenticate, authorizeAdminorManager, approveUserProfile); // Delete user profile
router.delete("/users/:email", authenticate, authorizeAdminorManager, deleteUserProfile); // Delete user profile
// PUT /api/users/:userId/image
router.get("/:referralCode",  authenticate, getReferralList);
router.get("/referralCode/:id", getReferralListByAdmin);
router.put('/:userId/image', upload.single('file'), editUserImage);
router.post("/login", loginUser); // Login user
router.post("/survey", authenticate, submitFinancialSurvey); //  user
router.post("/logout", logoutUser); // Logout user




export default router;
