// Single re-export point for the shared package.
// The relative path keeps Cloud Functions deploy-safe: tsup bundles this file,
// so the deployed function does not need the workspace package at runtime.
export * from '../../../packages/shared/src/index';
