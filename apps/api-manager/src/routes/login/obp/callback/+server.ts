/*
 * Copyright (C) 2025-2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
import { createLogger, safeInternalPath } from "@obp/shared/utils";
import { takeCodeVerifier } from "@obp/shared/server/oauth";
const logger = createLogger("OBPLoginCallback");
import { oauth2ProviderFactory } from "$lib/oauth/providerFactory";
import type { OAuth2Tokens } from "arctic";
import type { RequestEvent } from "@sveltejs/kit";
import { error } from "@sveltejs/kit";
import { env } from "$env/dynamic/public";
import { OBP_API_URL } from "$lib/config";

export async function GET(event: RequestEvent): Promise<Response> {
  // Check for OAuth error responses first (e.g., invalid credentials)
  const oauthError = event.url.searchParams.get("error");
  const errorDescription = event.url.searchParams.get("error_description");

  if (oauthError) {
    logger.warn(`OAuth error received: ${oauthError}`, errorDescription);

    // Clean up the state cookie
    event.cookies.delete("obp_oauth_state", {
      path: "/",
    });

    // Provide user-friendly error messages
    let userMessage = "Authentication failed. Please try again.";

    if (oauthError === "invalid_grant") {
      if (errorDescription?.toLowerCase().includes("password")) {
        userMessage =
          "Invalid username or password. Please check your credentials and try again.";
      } else if (errorDescription?.toLowerCase().includes("token")) {
        userMessage = "Session expired. Please try logging in again.";
      } else {
        userMessage =
          errorDescription || "Invalid credentials. Please try again.";
      }
    } else if (oauthError === "access_denied") {
      userMessage =
        "Access was denied. Please contact your administrator if you believe this is an error.";
    } else if (errorDescription) {
      userMessage = errorDescription.replace(/\+/g, " ");
    }

    // Redirect back to login page with error message
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent(userMessage)}`,
      },
    });
  }

  const storedState = event.cookies.get("obp_oauth_state");

  const codeVerifier = takeCodeVerifier(event.cookies, "obp_oauth_state");
  const code = event.url.searchParams.get("code");
  const recievedState = event.url.searchParams.get("state");

  if (storedState === null) {
    logger.error("No stored state cookie found");
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Session expired. Please try logging in again.")}`,
      },
    });
  }

  if (code === null) {
    logger.error("No authorization code received");
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("No authorization code received. Please try again.")}`,
      },
    });
  }

  if (recievedState === null) {
    logger.error("No state parameter received");
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Invalid request. Please try again.")}`,
      },
    });
  }

  if (storedState !== recievedState) {
    logger.warn("State mismatch:", {
      stored: storedState,
      received: recievedState,
    });
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Security validation failed. Please try logging in again.")}`,
      },
    });
  }

  const [actualState, provider] = storedState.split(":");
  logger.debug("Received state:", recievedState);
  if (!provider) {
    logger.error("Provider not found in state:", storedState);
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Invalid authentication state. Please try again.")}`,
      },
    });
  }

  const oauthClient = oauth2ProviderFactory.getClient(provider);
  if (!oauthClient) {
    logger.error(`OAuth client for provider "${provider}" not found.`);
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Authentication provider not available. Please contact your administrator.")}`,
      },
    });
  }

  // Validate the authorization code and exchange it for tokens
  const token_endpoint = oauthClient.OIDCConfig?.token_endpoint;
  if (!token_endpoint) {
    logger.error(
      "Token endpoint not found in OIDC configuration for provider:",
      provider,
    );
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Authentication service misconfigured. Please contact your administrator.")}`,
      },
    });
  }

  let tokens: OAuth2Tokens;
  try {
    tokens = await oauthClient.validateAuthorizationCode(
      token_endpoint,
      code,
      codeVerifier,
    );
  } catch (e: any) {
    logger.error("Error validating authorization code:", e);

    // Check if this is a token exchange error with more details
    const errorMessage = e?.message || "Unknown error";
    logger.error("Token exchange error details:", errorMessage);

    // Clean up the state cookie
    event.cookies.delete("obp_oauth_state", {
      path: "/",
    });

    let userMessage = "Authentication failed. Please try again.";
    if (
      errorMessage.toLowerCase().includes("invalid") ||
      errorMessage.toLowerCase().includes("expired")
    ) {
      userMessage = "Your login session expired. Please try again.";
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent(userMessage)}`,
      },
    });
  }

  // Get rid of the state cookie
  event.cookies.delete("obp_oauth_state", {
    path: "/",
  });

  let idToken;
  try {
    idToken = tokens.idToken();
  } catch (error) {
    // ID token might not be available for all providers/flows
    idToken = undefined;
  }

  // Google access tokens are opaque and can't be validated by OBP;
  // the id_token is the JWT that OBP verifies against Google's JWKS.
  const obpAccessToken =
    provider === "google" ? idToken : tokens.accessToken();
  if (!obpAccessToken) {
    logger.error(`No token to call OBP with from provider ${provider} (Google must return an id_token).`);
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("The login provider did not return a token OBP can use. Please try again or contact your administrator.")}`,
      },
    });
  }

  logger.debug(`OBP_API_URL from config: ${OBP_API_URL}`);
  const currentUserUrl = `${OBP_API_URL}/users/current`;
  logger.info("Fetching current user from OBP:", currentUserUrl);
  const currentUserRequest = new Request(currentUserUrl);

  currentUserRequest.headers.set("Authorization", `Bearer ${obpAccessToken}`);
  logger.debug("Making OBP current user request with access token");

  const currentUserResponse = await fetch(currentUserRequest);
  if (!currentUserResponse.ok) {
    const errorText = await currentUserResponse.text();
    logger.error(
      `OBP current user request failed - Status: ${currentUserResponse.status}, Response: ${errorText}`,
    );

    // Clean up the state cookie
    event.cookies.delete("obp_oauth_state", {
      path: "/",
    });

    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Failed to retrieve user information. Please try again or contact your administrator.")}`,
      },
    });
  }
  const user = await currentUserResponse.json();
  logger.info(
    `Successfully fetched current user from OBP - User ID: ${user.user_id}, Email: ${user.email}, Username: ${user.username || "N/A"}`,
  );
  logger.debug("Full current user data:", user);

  if (user.user_id) {
    // Store user data in session
    const { session } = event.locals;
    await session.setData({
      user: user,
      userRefreshedAt: Date.now(),
      oauth: {
        access_token: obpAccessToken,
        refresh_token: tokens.refreshToken(),
        provider: provider,
      },
    });
    await session.save();
    logger.debug("Session data set:", session.data);

    // Redirect to the originally requested URL if available
    // Only a path on this site, rebuilt by safeInternalPath, is used: never the cookie value itself.
    const redirectTo = safeInternalPath(event.cookies.get("obp_redirect_to")) ?? "/";
    event.cookies.delete("obp_redirect_to", { path: "/" });

    return new Response(null, {
      status: 302,
      headers: {
        Location: redirectTo,
      },
    });
  } else {
    logger.error(
      "Invalid user data received from OBP - missing user_id:",
      user,
    );

    // Clean up the state cookie
    event.cookies.delete("obp_oauth_state", {
      path: "/",
    });

    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?error=${encodeURIComponent("Invalid user data received. Please contact your administrator.")}`,
      },
    });
  }
}
