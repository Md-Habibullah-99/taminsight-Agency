import { useEffect, useState } from 'react';
import { withBase } from '../utils/withBase.js';

const TIME_ZONE = 'Asia/Dhaka';
const CITY = 'Dhaka';
// Set VITE_OPENWEATHER_API_KEY in .env.local (and in your build environment).
const API_KEY = import.meta.env.VITE_OPENWEATHER_API_KEY;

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
    if (!API_KEY) {
      setWeather((w) => ({ ...w, temperature: 'N/A' }));
      return undefined;
    }
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch(
          `https://api.openweathermap.org/data/2.5/weather?q=${CITY}&units=metric&appid=${API_KEY}`,
          { signal: controller.signal },
        );
        const data = await res.json();
        if (!data?.main || !data?.weather?.[0]) throw new Error('Bad weather payload');
        const [current] = data.weather;
        setWeather({
          temperature: `${data.main.temp.toFixed(1)}°C`,
          icon: iconFor(current.main),
          description: current.description || current.main || 'weather',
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
