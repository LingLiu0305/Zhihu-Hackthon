const assetRoot = '/assets/main-menu-v1/'
const canvas = { width: 853, height: 1844 }
const cropTop = 440
const visibleHeight = canvas.height - cropTop

const objects = [
  { id: 'window', label: '雪窗', bounds: [28, 610, 347, 352], art: [28, 610, 347, 341], badge: [119, 903, 150, 59] },
  { id: 'memo', label: '便签', bounds: [522, 647, 268, 278], art: [522, 647, 268, 253], badge: [578, 866, 155, 59] },
  { id: 'backpack', label: '双背包', bounds: [23, 1134, 221, 274], art: [23, 1134, 221, 252], badge: [78, 1349, 143, 59] },
  { id: 'journal', label: '我的手帐', bounds: [588, 1184, 262, 286], art: [588, 1184, 262, 286], badge: [644, 1345, 150, 59] },
]

function position([x, y, width, height], [left, top, totalWidth, totalHeight]) {
  return {
    left: (x - left) / totalWidth * 100 + '%',
    top: (y - top) / totalHeight * 100 + '%',
    width: width / totalWidth * 100 + '%',
    height: height / totalHeight * 100 + '%',
  }
}

const view = [0, cropTop, canvas.width, visibleHeight]
const foxBounds = [277, 1010, 264, 382]

export default function SnowhouseScene({ away, returning, unread, noteStatus, onOpen, onCare }) {
  return <div className="wf-scene">
    <img className="wf-scene-background" src={assetRoot + '00_background/background.png'} alt="" draggable="false"
      style={position([0, 0, canvas.width, canvas.height], view)}/>
    {objects.map(({ id, label, bounds, art, badge }) => {
      const open = onOpen[id]
      const Element = open ? 'button' : 'div'
      return <Element key={id} className="wf-scene-entry" style={position(bounds, view)}
        {...(open ? { 'aria-label': id === 'backpack' && unread ? label + '，' + unread + '条未读' : label, onClick: open } : {})}>
        <img src={assetRoot + '01_functions/' + id + '.png'} alt={open ? '' : label} draggable="false" style={position(art, bounds)}/>
        <img src={assetRoot + '02_ui/' + id + '_label.png'} alt="" draggable="false" style={position(badge, bounds)}/>
        {id === 'memo' && <div className="wf-scene-note" role="status"><strong>{noteStatus.title}</strong><p>{noteStatus.text}</p></div>}
        {id === 'backpack' && unread > 0 && <span className="wf-scene-unread" aria-hidden="true">{unread}</span>}
      </Element>
    })}
    {(!away || returning) && <img className={'wf-scene-fox' + (returning ? ' wf-scene-returning' : '')}
      style={position(foxBounds, view)} src={assetRoot + '03_character/kanshan.png'} alt="看山" draggable="false"/>}
    {onCare && <div className="wf-scene-care"><p>最近还顺利吗？如果累了，我们可以一起调整。</p>
      <button onClick={onCare}>聊聊这次实践</button></div>}
  </div>
}
