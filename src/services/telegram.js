export function useTelegram() {
  const fetchUpdateMarker = async () => {
    try {
      const response = await fetch('/updDate.json', { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`Failed to fetch updDate.json: ${response.status}`);
      }

      let marker = null;

      try {
        const data = await response.json();
        marker = data?.lastUpdate || null;
        if (marker) {
          return marker;
        }
      } catch (jsonError) {
        console.warn('Failed to parse updDate.json, falling back to Last-Modified header:', jsonError);
      }

      marker = response.headers.get('Last-Modified');
      return marker || new Date().toISOString();
    } catch (error) {
      console.error('Не удалось получить информацию об обновлении:', error);
      return null;
    }
  };

  const initUpdate = async () => {
    if (!localStorage.getItem('updDate')) {
      const marker = await fetchUpdateMarker();
      if (marker) {
        localStorage.setItem('updDate', marker);
      }
    }
  };

  const setUpdate = (newDate) => {
    localStorage.setItem('updDate', newDate);
  };

  return {
    tg: null,
    initData: null,
    user: null,
    userAddress: null,
    networkFee: null,
    initUpdate,
    setUpdate,
    fetchUpdateMarker
  };
}
