const normalizeMarker = (value) => {
  if (value === null || value === undefined) {
    return null;
  }

  const stringValue = value.toString().trim();
  if (!stringValue) {
    return null;
  }

  const parsed = new Date(stringValue);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  return stringValue;
};

export function useTelegram() {
  const fetchUpdateMarker = async () => {
    try {
      const response = await fetch('/updDate.json', { cache: 'no-cache' });
      if (!response.ok && response.status !== 304) {
        throw new Error(`Failed to fetch updDate.json: ${response.status}`);
      }

      let marker = null;

      if (response.status !== 304) {
        const contentType = response.headers.get('Content-Type') || '';
        if (contentType.includes('application/json')) {
          try {
            const data = await response.json();
            marker = data?.lastUpdate || null;
          } catch (jsonError) {
            console.warn('Failed to parse updDate.json, falling back to Last-Modified header:', jsonError);
          }
        }
      }

      marker = marker || response.headers.get('Last-Modified');
      return normalizeMarker(marker);
    } catch (error) {
      console.error('Не удалось получить информацию об обновлении:', error);
      return null;
    }
  };

  const initUpdate = async () => {
    const stored = normalizeMarker(localStorage.getItem('updDate'));
    if (stored) {
      localStorage.setItem('updDate', stored);
      return;
    }

    const marker = await fetchUpdateMarker();
    if (marker) {
      localStorage.setItem('updDate', marker);
    }
  };

  const setUpdate = (newDate) => {
    const normalized = normalizeMarker(newDate) || new Date().toISOString();
    localStorage.setItem('updDate', normalized);
  };

  return {
    tg: null,
    initData: null,
    user: null,
    userAddress: null,
    networkFee: null,
    initUpdate,
    setUpdate,
    fetchUpdateMarker,
    normalizeMarker
  };
}
