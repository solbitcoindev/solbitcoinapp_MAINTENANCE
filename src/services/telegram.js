export function useTelegram() {
  const initUpdate = async () => {
    if (!localStorage.getItem('updDate')) {
      try {
        const headResponse = await fetch('/updDate.json', { cache: 'no-cache', method: 'HEAD' });
        const lastModified = headResponse.headers.get('Last-Modified');
        if (lastModified) {
          localStorage.setItem('updDate', lastModified);
        } else {
          localStorage.setItem('updDate', new Date().toISOString());
        }
      } catch (error) {
        console.error('Ошибка получения updDate.json:', error);
      }
    }
  }

  const setUpdate = (newDate) => {
    localStorage.setItem('updDate', newDate);
  }

  return {
    tg: null,
    initData: null,
    user: null,
    userAddress: null,
    networkFee: null,
    initUpdate,
    setUpdate
  }
}
