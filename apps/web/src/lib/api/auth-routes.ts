import { CSRF_HEADER } from './client';
import { networkProblem, parseProblem } from '@multishop/shared/problem';

/** `/api/auth/{login,logout}` — tokenlar faqat serverda (httpOnly cookie). */
export async function postAuth(action: 'login' | 'logout', body: unknown): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/auth/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch (e) {
    throw networkProblem(e);
  }
  if (!res.ok) throw await parseProblem(res);
}
