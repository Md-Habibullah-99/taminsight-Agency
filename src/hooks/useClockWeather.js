import { useEffect, useState } from 'react';
import { withBase } from '../utils/withBase.js';
import { api } from '../utils/api.js';

const TIME_ZONE = 'Asia/Dhaka';

const ICONS = { Clouds: 'clouds.svg', Rain: 'rain.svg', Snow: 'snow.svg', Night: 'moon.png', Clear: 'clear.svg' };
const iconFor = (main) => withBase(`/images/footerElements/watherIcons/${ICONS[main] ?? ICONS.Clear}`);

const formatTime = () =>
  new Date().toLocaleString('en-US', { hour: 'numeric', minute: 'numeric', hour12: true, timeZone: TIME_ZONE });

/** Current Dhaka time (updated every minute) and weather (every 10 minutes). */
export default function useClockWeather() {
  const [time, setTime] = useState(formatTime);
  const [weather, setWeather] = useState({ temperature: '9°C', icon: iconFor('Clear'), description: '' });

  useEffect(() => {
    const id = setInterval(() => setTime(formatTime()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        // The backend proxies OpenWeather so the API key never reaches the browser.
        const data = await api('/api/weather', { signal: controller.signal });
        setWeather({
          temperature: `${data.temperature.toFixed(1)}°C`,
          icon: iconFor(data.main),
          description: data.description || data.main || 'weather',
        });
      } catch (err) {
        if (err.name !== 'AbortError') setWeather((w) => ({ ...w, temperature: 'N/A' }));
      }
    };
    load();
    const id = setInterval(load, 600_000);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, []);

  return { time, ...weather };
}
