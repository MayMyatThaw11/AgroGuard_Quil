import { ApiError } from './apiError.ts';
import { OFFLINE_UNSIGNED, currentSession, resumeStoredSession, type SessionState } from './session.ts';

export type Gate = SessionState | { error: string };

// What the app shows before any farm data: the sign-in screen (null), an error with a
// retry, or the app itself. Only an answer from the server that says no sign-in is
// needed opens the app. A server that cannot be reached never does: it is an error,
// unless this device already holds a sign-in and is working offline.
export async function checkSession(signal?: AbortSignal): Promise<Gate> {
  try {
    return await currentSession(signal);
  } catch (err) {
    if (signal?.aborted) return null;
    if (err instanceof ApiError) return { error: err.message };
    const unreachable =
      err instanceof TypeError || ((err instanceof DOMException || err instanceof Error) && err.name === 'TimeoutError');
    if (!unreachable) return { error: 'Could not verify your session. Please retry.' };
    return resumeStoredSession() ?? { error: OFFLINE_UNSIGNED };
  }
}
