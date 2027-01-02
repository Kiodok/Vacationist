export {
  supabase,
  AUTH_STORAGE_KEY,
  reconnectRealtime,
  refreshSessionQuietly,
  startAuthAutoRefresh,
  stopAuthAutoRefresh,
} from './client';
export { SECURE_STORE_OPTIONS, lastSecureReadFailed } from './storage';
export type { Database } from './database.types';

export {
  readStoredSession,
  readStoredSessionResult,
  getUserIdOfflineSafe,
  hasStoredSession,
  looksSessionValid,
  NotAuthenticatedError,
} from './session';
export type { StoredSession, StoredSessionResult } from './session';

export {
  getGoogleOAuthUrl,
  getGoogleGuestUpgradeOAuthUrl,
  signInWithMagicLink,
  signInAnonymously,
  setSessionFromUrl,
  signInWithGoogleIdToken,
  linkGuestWithGoogle,
  signInWithAppleIdToken,
  linkGuestWithApple,
  exchangeAppleAuthCode,
  revokeAppleToken,
  linkGuestWithMagicLink,
  finalizeGuestAccountUpgrade,
  deleteOwnAccount,
  signOut,
  getSession,
  onAuthStateChange,
  attemptLinkIdentity,
  previewAccountLink,
  commitAccountLink,
  getLinkedIdentities,
  unlinkProviderIdentity,
} from './auth';

export { getUserProfile, ensureUserProfile, ensureUserProfileWithStatus, claimSignupAttribution, updateUserProfile, uploadAvatar, getUsersByIds } from './users';

export { getTrips, getTrip, getTripTabContent, getTripTabUnread, markTripTabSeen, getMyTripsUnreadSummary, EMPTY_TRIP_TAB_UNREAD, createTrip, createTripFromCalculator, updateTrip, softDeleteTrip, TripNotFoundError, subscribeToTripRealtime, unsubscribeFromTrip, getTripCostSummary, getMyTripCostShares } from './trips';
export type { TripRealtimeCallbacks, TripCalculatorImport } from './trips';

export { getTripMembers, removeTripMember, leaveTrip, updateMemberRole, getCurrentMemberRole } from './members';
export type { TripMemberWithUser } from './members';

export { createInviteToken, getActiveInvites, revokeInvite, redeemInviteToken, previewInviteToken, getTripInviteStats, getRecentCollaborators, inviteUsersToTrip } from './invites';

export {
  getAllActivities,
  getActivitiesPage,
  ACTIVITY_PAGE_SIZE,
  getActivity,
  createActivity,
  updateActivity,
  softDeleteActivity,
  closeActivityVoting,
  reopenActivityVoting,
  revealActivityVotes,
  revealMysteryActivity,
  getTripBlindVoteCounts,
  getActivityVotes,
  getTripActivityVotes,
  getActivityVotesForTrips,
  castActivityVote,
  removeActivityVote,
  subscribeToMysteryChanges,
  unsubscribeFromMysteryChanges,
  subscribeToActivityVotingRealtime,
  unsubscribeFromActivityVoting,
  getActivitiesForTrips,
  subscribeToCalendarActivitiesRealtime,
  unsubscribeFromCalendarActivities,
} from './activities';
export type { ActivityVotingRealtimeCallbacks, CalendarActivityRealtimeCallbacks, ActivitiesPage } from './activities';

export {
  getAccommodations,
  getAccommodation,
  createAccommodation,
  updateAccommodation,
  softDeleteAccommodation,
  closeAccommodationVoting,
  reopenAccommodationVoting,
  revealAccommodationVotes,
  getAccommodationVotes,
  castAccommodationVote,
  removeAccommodationVote,
  subscribeToAccommodationVotingRealtime,
  unsubscribeFromAccommodationVoting,
} from './accommodations';
export type { AccommodationVotingRealtimeCallbacks } from './accommodations';

export {
  getAccommodationNotes,
  createAccommodationNote,
  updateAccommodationNote,
  deleteAccommodationNote,
} from './accommodation-notes';

export {
  EXPENSE_PAGE_SIZE,
  getExpenses,
  getAllExpenses,
  hasBusinessCosts,
  renderBusinessExpensePdf,
  createExpense,
  updateExpenseWithSplits,
  updateExpenseMetadata,
  archiveExpense,
  unarchiveExpense,
  getExpenseSplits,
  getTripBalances,
  getTripExpenseCategoryTotals,
  settleExpenseSplit,
  unsettleExpenseSplit,
  coverSplit,
  uncoverSplit,
  settleAllExpenses,
  getSettlementReceipts,
  getSettlementReceipt,
  subscribeToExpensesRealtime,
  unsubscribeFromExpenses,
} from './expenses';
export type { ExpenseRealtimeCallbacks } from './expenses';

export {
  getShoppingLists,
  createShoppingList,
  updateShoppingList,
  archiveShoppingList,
  unarchiveShoppingList,
  deleteShoppingList,
  getShoppingItems,
  getAllShoppingItemsForTrip,
  createShoppingItem,
  updateShoppingItem,
  softDeleteShoppingItem,
  subscribeToShoppingItems,
  unsubscribeFromShoppingItems,
  subscribeToShoppingSync,
  broadcastShoppingItemsRemoved,
} from './shopping';
export type { ShoppingRealtimeCallbacks } from './shopping';

export {
  getRecipes,
  getRecipe,
  createRecipe,
  updateRecipe,
  deleteRecipe,
  addIngredient,
  updateIngredient,
  deleteIngredient,
  getRecipeShoppingStatus,
  addRecipeToShoppingList,
  subscribeToRecipesRealtime,
  unsubscribeFromRecipes,
  subscribeToIngredientsRealtime,
  unsubscribeFromIngredients,
} from './recipes';
export type { RecipeRealtimeCallbacks, IngredientRealtimeCallbacks, RecipeShoppingListInfo } from './recipes';

export {
  getPreworkTopics,
  createPreworkTopic,
  updatePreworkTopic,
  deletePreworkTopic,
  getTopicPreferences,
  getMyTopicPreferences,
  upsertTopicPreferences,
  deleteTopicPreferences,
  resetTopicPreferences,
  subscribeToPreworkTopicsRealtime,
  unsubscribeFromPreworkTopics,
  subscribeToPreworkRealtime,
  unsubscribeFromPrework,
} from './prework';
export type { PreworkRealtimeCallbacks, PreworkTopicRealtimeCallbacks } from './prework';

export {
  getTransferFlights,
  getTransferFlight,
  createTransferFlight,
  updateTransferFlight,
  softDeleteTransferFlight,
  closeTransferFlightVoting,
  reopenTransferFlightVoting,
  bookTransferFlight,
  getTransferFlightVotes,
  getTransferFlightVotesBatch,
  castTransferFlightVote,
  removeTransferFlightVote,
  getTransferFlightPassengers,
  setTransferFlightPassengers,
  subscribeToFlightVotingRealtime,
  unsubscribeFromFlightVoting,
} from './transferFlights';
export type { FlightVotingRealtimeCallbacks } from './transferFlights';

export {
  getTransferVehicles,
  createTransferVehicle,
  updateTransferVehicle,
  softDeleteTransferVehicle,
  getTransferVehiclePassengers,
  addTransferVehiclePassenger,
  removeTransferVehiclePassenger,
  updateTransferVehiclePassenger,
  joinVehicle,
  leaveVehicle,
  subscribeToVehicleRealtime,
  unsubscribeFromVehicleRealtime,
} from './transferVehicles';
export type { VehicleRealtimeCallbacks } from './transferVehicles';

export {
  getTransferRentals,
  createTransferRental,
  updateTransferRental,
  softDeleteTransferRental,
  subscribeToRentalRealtime,
  unsubscribeFromRentalRealtime,
} from './transferRentals';
export type { RentalRealtimeCallbacks } from './transferRentals';

export {
  getTransferPublicTransport,
  createTransferPublicTransport,
  updateTransferPublicTransport,
  softDeleteTransferPublicTransport,
  getPublicTransportPassengers,
  addPublicTransportPassenger,
  removePublicTransportPassenger,
  subscribeToPublicTransportRealtime,
  unsubscribeFromPublicTransportRealtime,
} from './transferPublicTransport';
export type { PublicTransportRealtimeCallbacks } from './transferPublicTransport';

export { subscribeToTransferRealtime, unsubscribeFromTransfer } from './transferRealtime';
export type { TransferRealtimeCallbacks } from './transferRealtime';

export { uploadDocumentFile, getSignedDocumentUrl, deleteDocumentFile } from './documentStorage';

export {
  getExpenseDocuments,
  uploadExpenseDocument,
  getExpenseDocumentUrl,
  deleteExpenseDocument,
} from './expenseDocuments';

export {
  getTransferFlightDocuments,
  uploadTransferFlightDocument,
  getTransferDocumentUrl,
  deleteTransferFlightDocument,
  getPublicTransportDocuments,
  uploadPublicTransportDocument,
  deletePublicTransportDocument,
} from './transferDocuments';

export {
  getActivityDocuments,
  uploadActivityDocument,
  getActivityDocumentUrl,
  deleteActivityDocument,
} from './activityDocuments';

export { getNotes, createNote, updateNote, deleteNote } from './notes';

export {
  MESSAGE_PAGE_SIZE,
  getTripMessages,
  createMessage,
  updateMessage,
  deleteMessage,
  getMessageById,
  subscribeToMessages,
  unsubscribeFromMessages,
} from './messages';
export type { MessageRealtimeCallbacks } from './messages';
export { getActivityNotes, createActivityNote, updateActivityNote, deleteActivityNote } from './activity-notes';

export {
  getNotifications,
  getTripNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
  getNotificationPreferences,
  updateNotificationPreferences,
  sendOrganizerNudge,
  subscribeToNotificationsRealtime,
  unsubscribeFromNotifications,
} from './notifications';
export type { NotificationRealtimeCallbacks } from './notifications';

export { upsertPushToken, deletePushToken } from './pushTokens';

export {
  getPackingCategories,
  getPackingItems,
  createPackingItem,
  updatePackingItem,
  softDeletePackingItem,
  copyPackingListToTrip,
  getSharedPackingItems,
  createSharedPackingItem,
  updateSharedPackingItem,
  claimSharedPackingItem,
  unclaimSharedPackingItem,
  softDeleteSharedPackingItem,
  getLostFoundCases,
  createLostFoundCase,
  updateLostFoundCase,
  resolveLostFoundCase,
  unresolveLostFoundCase,
  deleteLostFoundCase,
} from './stuff';

export {
  getMyTravelDocuments,
  getMyTravelDocumentExpirySummary,
  upsertTravelDocument,
  deleteTravelDocument,
  createDocumentAccessRequest,
  respondToDocumentAccessRequest,
  getMyPendingAccessRequests,
  getMemberDocumentAccessList,
  revealMemberDocuments,
  revokeDocumentAccess,
  getMyActiveGrants,
} from './travelDocuments';

export { logAnalyticsEvent, reportSignUpAttribution } from './analytics';

export { getCurrencies, getLatestExchangeRates } from './currencies';

export { upsertWebPushSubscription, deleteWebPushSubscription } from './webPush';

export {
  getRestoreRegistrationOptions,
  verifyRestoreRegistration,
  getRestoreAuthenticationOptions,
  verifyRestoreAuthentication,
  deleteRestoreCredential,
  signInWithRestoreTokenHash,
} from './restoreCredentials';

export {
  RoadmapRateLimitError,
  RoadmapAuthRequiredError,
  getRoadmapFeatures,
  getRoadmapFeature,
  toggleRoadmapUpvote,
  submitFeatureRequest,
  isCurrentUserRoadmapAdmin,
  createRoadmapFeature,
  updateRoadmapFeature,
  deleteRoadmapFeature,
  getRoadmapFeatureRequests,
  updateRoadmapFeatureRequestStatus,
  deleteRoadmapFeatureRequest,
  notifyRoadmapRequester,
} from './roadmap';

export { fetchLinkPreview } from './linkPreview';
