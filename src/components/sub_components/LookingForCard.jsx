import { withBase } from "../../utils/withBase";

/** Grid of "who we're looking for" cards (image, title, description). */
export default function LookingForCard({ card_arr = [] }) {
  return (
    <div className="looking-for-card-container">
      {card_arr.map((card) => (
        <div key={card.title} className="looking-for-card-sub-container">
          <div className="looking-for-img-container">
            <img src={withBase(card.img)} alt={card.title} loading="lazy" />
          </div>
          <h6>{card.title}</h6>
          <p>{card.description}</p>
        </div>
      ))}
    </div>
  );
}
