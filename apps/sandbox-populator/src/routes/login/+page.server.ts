import type { PageServerLoad } from './$types';
import { oauth2ProviderManager } from '$lib/server/oauth';

export const load: PageServerLoad = async ({ url }) => {
	const errorMessage = url.searchParams.get('error');

	return {
		availableProviders: oauth2ProviderManager.getAvailableProviders(),
		unavailableProviders: oauth2ProviderManager.getUnavailableProviders(),
		errorMessage
	};
};
