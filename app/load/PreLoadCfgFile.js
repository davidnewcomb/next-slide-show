'use client'

import { useCallback, useEffect, useState } from 'react'
import { readCfgFile } from '../server'
import { isVideo } from '../cfg'
import { useSearchParams } from 'next/navigation'
import TableRow from './TableRow'
import ScreenShow from './ScreenShow'



// Fills the browser cache. The backend hands the file over as it is, so one
// address covers every view of a picture - how the slideshow will go on to
// turn or zoom it is no business of the preload.
const formatForPreLoad = (obj) => {
	const { cfg, list } = obj
	const { dir } = cfg

	return list.map((it, idx) => {
		return { loaded: false, url: `/api/img/${it.src}?dir=${encodeURI(dir)}`, idx: idx, video: isVideo(it.src) }
	})
}

export default function PreLoadCfgFile(props) {
	const [newFilename, setNewFilename] = useState('')
	const [message, setMessage] = useState('')
	const searchParams = useSearchParams()
	const [items, setItems] = useState([])

	const loadExisting = useCallback(() => {
		console.log('loadExisting:filename=', newFilename)
		readCfgFile(newFilename)
			.then((obj) => {
				if (obj.error) {
					setMessage(obj.message)
					return
				}
				console.log('===========')
				console.log('loadExisting=', obj)

				const items = formatForPreLoad(obj)
				console.log('items', items)
				console.log('===========')

				setItems(items)
			})
			.catch((err) => {
				console.log('ERROR: loadExisting=', err)
				setMessage(err.toString())
			})
	}, [newFilename])

	const onChangeHandler = useCallback((e) => {
		setNewFilename(e.target.value)
	}, [])

	const finishImageLoad = useCallback((idx) => {
		if (items.length === 0) {
			return
		}

		console.log(`finishImageLoad idx=${idx}`)

		//		setTimeout(() => {
		const newItems = [...items]
		newItems[idx].loaded = true
		setItems(newItems)
		//		}, 1000)

	}, [items])

	useEffect(() => {
		if (searchParams.get('cfgfile')) {
			setNewFilename(searchParams.get('cfgfile'))
		}
	}, [searchParams])

	return (
		<div className="container">
			<ScreenShow items={items} finishImageLoad={finishImageLoad} />
			<table className="table">
				<tbody>
					<tr>
						<th>Index</th>
						<td><input type="text" value={newFilename} onChange={onChangeHandler} className="form-control" /></td>
						<td><button onClick={loadExisting} className="btn btn-primary">Load</button></td>
					</tr>
					<tr>
						<td colSpan={3}><div className="errortext">{message}</div></td>
					</tr>

					{items.map(it => <TableRow key={it.idx} idx={it.idx} url={it.url} loaded={it.loaded} />)}
				</tbody>
			</table>
		</div>
	)
}
