import useClockWeather from '../../hooks/useClockWeather.js';

export default function FooterSecondary() {
  const { time, temperature, icon, description } = useClockWeather();

  return (
    <div className="footer_secondary">
      <div className="global-padding">
        <div className="container-large">
          <div className="footer_secondary-grid">
            <div className="footer_grid-col">
              <div className="text-body-small weight-medium c-text-tertiary">
                Developed by Habibullah{' '}
                <a href="https://www.github.com/md-habibullah-99/" target="_blank" rel="noopener noreferrer">(GitHub</a>{' '}
                <a href="https://www.linkedin.com/in/habibullah123/" target="_blank" rel="noopener noreferrer">LinkedIn)</a>
              </div>
            </div>
            <div className="footer_grid-col">
              <div className="location text-small-s">
                <div className="location_col">
                  <div className="c-text-tertiary">Dhaka</div>
                </div>
                <div className="location_col">
                  <div id="temperature" className="c-text-tertiary">{temperature}</div>
                </div>
                <div className="location_col">
                  <div id="time" className="c-text-tertiary">{time}</div>
                </div>
                <div className="location_col weather">
                  <img id="weather-icon" loading="lazy" alt={description} src={icon} className="weather_icon" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
