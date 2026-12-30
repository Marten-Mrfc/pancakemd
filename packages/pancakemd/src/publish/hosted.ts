/** The public address of the site, from what Netlify and Vercel put in the environment of a build. */
export function hostedAddress(env: Record<string, string | undefined>): string | undefined {
	if (env.NETLIFY && env.URL) {
		return env.URL;
	}
	if (env.VERCEL && env.VERCEL_PROJECT_PRODUCTION_URL) {
		return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
	}
	return undefined;
}
