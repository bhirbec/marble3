// The website stages, as `hosting/deploy` and publish.mjs name them: each one's stack, and the
// origin its site is reached at (a preview has only its cloudfront.net name, read from the stack).
export const STAGES = {
  prod: { stack: 'marble3-prod-website', site: 'https://marble3.dev' },
  staging: { stack: 'marble3-staging-website', site: 'https://staging.marble3.dev' },
  preview: { stack: 'marble3-preview-website', site: null },
};

/** The site's origin for `stage`, given its stack's outputs. */
export const siteOrigin = (stage, outputs) => STAGES[stage].site ?? `https://${outputs.SiteDomain}`;
