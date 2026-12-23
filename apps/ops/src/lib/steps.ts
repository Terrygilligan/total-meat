// Friendly labels for the provisioner's 22 ordered steps
// (scripts/provisioner/index.mjs STEPS — keep in sync).
export const STEP_ORDER = [
  'createProject',
  'addFirebase',
  'enableCoreApis',
  'createFirestore',
  'linkBilling',
  'enableApis',
  'createAppEngine',
  'writeSecrets',
  'createHostingSite',
  'createWebApp',
  'configureAuth',
  'createStorage',
  'scaffoldBrand',
  'buildWeb',
  'writeDeployConfig',
  'deploySilo',
  'seedBrand',
  'createOwnerAccess',
  'fixIam',
  'capInstances',
  'setArPolicy',
  'verifyLive',
] as const;

export const STEP_LABELS: Record<string, string> = {
  queued: 'Waiting for a builder…',
  createProject: 'Creating your project',
  addFirebase: 'Enabling Firebase',
  enableCoreApis: 'Switching on core services',
  createFirestore: 'Setting up the database',
  linkBilling: 'Linking billing',
  enableApis: 'Enabling APIs',
  createAppEngine: 'Preparing the scheduler',
  writeSecrets: 'Writing secrets',
  createHostingSite: 'Reserving your web address',
  createWebApp: 'Creating the web app',
  configureAuth: 'Setting up sign-in',
  createStorage: 'Creating storage',
  scaffoldBrand: 'Applying your brand',
  buildWeb: 'Building your site',
  writeDeployConfig: 'Preparing the deploy',
  deploySilo: 'Deploying your shop (the long step)',
  seedBrand: 'Stocking your catalog',
  createOwnerAccess: 'Creating your admin account',
  fixIam: 'Repairing permissions',
  capInstances: 'Setting safety limits',
  setArPolicy: 'Configuring cleanup',
  verifyLive: 'Verifying your site is live',
  done: 'Done — your site is live!',
};

export function stepIndex(step: string | undefined): number {
  if (!step || step === 'queued') return -1;
  if (step === 'done') return STEP_ORDER.length;
  if (step.startsWith('lifecycle:')) return STEP_ORDER.length;
  return STEP_ORDER.indexOf(step as (typeof STEP_ORDER)[number]);
}

export function stepProgress(step: string | undefined): number {
  const i = stepIndex(step);
  return Math.round(((i + 1) / (STEP_ORDER.length + 1)) * 100);
}

export function stepLabel(step: string | undefined): string {
  if (step?.startsWith('lifecycle:')) return `Maintenance: ${step.slice(10)}`;
  return STEP_LABELS[step || 'queued'] || step || 'Waiting for a builder…';
}
