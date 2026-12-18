export default function Card({
  number,
  name,
  isSelected = false,
  isDimmed = false,
  isJesterGlow = false,
  onClick,
  isPlayable = true,
  count = 1
}) {
  const isJester = number === 13;
  const displayNum = isJester ? 'J' : number;
  const safeName = name || String(number);
  const mainName = safeName.split(' (')[0];
  const subName = safeName.split(' (')[1]?.replace(')', '');

  const bgStyle = {
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/cards/${number}.webp)`,
    backgroundSize: 'cover',
    backgroundPosition: 'center'
  };

  const className = [
    'playing-card',
    isSelected ? 'selected' : '',
    isDimmed ? 'dimmed' : '',
    isJesterGlow ? 'jester-glow' : '',
    !isPlayable ? 'disabled' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {count > 1 && (
        <div className="card-count-badge" aria-hidden="true">
          x{count}
        </div>
      )}
      <div className="card-overlay-top" aria-hidden="true">
        <span className="card-number-text">{displayNum}</span>
      </div>

      <div className="card-overlay-bottom" aria-hidden="true">
        <span className="card-rank-main">{mainName}</span>
        {subName && <span className="card-rank-sub">{subName}</span>}
      </div>
    </>
  );

  if (onClick) {
    const label = `${mainName} (${displayNum})${count > 1 ? `, ${count}장` : ''}`;
    return (
      <button
        type="button"
        className={className}
        onClick={isPlayable && !isDimmed ? onClick : undefined}
        disabled={!isPlayable || isDimmed}
        aria-pressed={isSelected}
        aria-label={label}
        style={bgStyle}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={className}
      style={bgStyle}
      role="img"
      aria-label={`${mainName} (${displayNum})`}
    >
      {content}
    </div>
  );
}
