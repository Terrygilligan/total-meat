#!/usr/bin/env node
/** One-off: delete the orphaned meatorderingapp functions from farmfresh-5e95e. */
import { execFileSync } from 'node:child_process';

const NODE = 'C:\\Program Files\\nodejs\\node.exe';
const FIREBASE = 'C:\\Users\\terry\\AppData\\Roaming\\npm\\node_modules\\firebase-tools\\lib\\bin\\firebase.js';

const names = [
  'approveAdminDeletion', 'batchArchiveOldOrders', 'chatWithAssistant',
  'cleanupOldCrashReports', 'dataRetentionCleanup', 'deleteUser',
  'formatAllRecipes', 'getAgentPerformanceMetrics', 'getAutomationStatus',
  'getOrderAnomalies', 'getOrderStatusAdvance', 'getVisionProcessingStats',
  'getWeightPrediction', 'getZoneAssignment', 'hourlySecurityUpdate',
  'incVideoView', 'invokeOrderAgent', 'manualSecurityUpdate',
  'restoreArchivedOrders', 'runAgentTest', 'runDataRetentionCleanup',
  'scheduledSecurityUpdate', 'setAdminRole', 'translateBlogPostContent',
  'translateProduct', 'translateRecipe', 'translateTestimonial',
  'translateUserContent', 'updateAutomationConfig',
];

for (const name of names) {
  try {
    execFileSync(NODE, [
      FIREBASE, 'functions:delete', name,
      '--region', 'us-central1', '--project', 'farmfresh-5e95e', '--force',
    ], { stdio: 'pipe' });
    console.log(`deleted ${name}`);
  } catch (e) {
    console.log(`FAILED ${name}: ${String(e.stdout || e.message).slice(0, 200)}`);
  }
}
console.log('done');
