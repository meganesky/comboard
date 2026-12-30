export async function postShared(
  path: '/api/guest/edit' | '/api/guest/revoke' | '/api/account/common-password',
  form: FormData,
) {
  if (location.protocol !== 'https:') throw Error('HTTPS required')
  const response = await fetch(path, {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.fromEntries(form)),
  })
  const data = (await response.json()) as { created?: number; error?: string }
  if (!response.ok)
    return {
      error: data.error ?? '操作に失敗しました。',
      conflict: response.status === 409,
      expired: response.status === 401,
    }
  return { created: data.created }
}
