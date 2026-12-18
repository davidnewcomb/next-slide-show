'use client'


export default function ScreenShow(props) {

	const { items, finishImageLoad } = props

	if (items.length === 0) {
		return <div>No items</div>
	}

	const images = items.filter(it => it.loaded !== true).filter((_, idx) => idx < 3)

	return (
		<div className="row">
			{images.map(item => (
				<div key={item.idx} className="col" style={{ border: '1px black solid' }}>
					{item.video
						// A video is counted as loaded once the browser has
						// enough of it to show a frame. There is no telling it
						// to fetch the whole file - the slideshow asks for a
						// video a piece at a time as it plays.
						? <video src={item.url} onLoadedData={() => finishImageLoad(item.idx)} onError={() => finishImageLoad(item.idx)} preload="auto" muted className="img-fluid" />
						: <img src={item.url} onLoad={() => finishImageLoad(item.idx)} className="img-fluid" />
					}
				</div>
			))}
		</div>
	)
}
