/** El retorno tras el login admite exclusivamente destinos internos del campus. */
export function campusReturnUrl(
  value: string | null | undefined,
): string | null {
  if (!value || !/^\/app(?:\/|[?#]|$)/.test(value)) return null;
  try {
    const path = decodeURIComponent(value.split(/[?#]/, 1)[0]);
    if (
      path.includes('\\') ||
      path.includes('//') ||
      path.split('/').some((segment) => segment === '..' || segment === '.')
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
