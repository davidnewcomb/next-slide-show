'use server'

import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { Readable } from 'stream'
import { isVideo } from '../../../cfg'

const getExtn = (imagePath) => {
	const ee = path.extname(imagePath).slice(1).toLowerCase()
	console.log(`filename=${imagePath} extension=${ee}`)
	if (ee === 'jpg') {
		return 'jpeg'
	}
	return ee
}

const fileToMimeType = (imagePath) => {
	const ee = getExtn(imagePath)
	if (ee === 'mp4') {
		return 'video/mp4'
	}
	return `image/${ee}`
}

// `Range: bytes=x-y`, with either end allowed to be left off. Anything else -
// several ranges in one header, or a unit other than bytes - is handed back as
// null and served whole, which a client is always allowed to be given.
const parseRange = (header, size) => {
	if (!header) {
		return null
	}
	const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
	if (!m) {
		return null
	}
	const [, fromText, toText] = m
	if (fromText === '' && toText === '') {
		return null
	}
	// No start means the last n bytes.
	const start = fromText === '' ? Math.max(0, size - parseInt(toText)) : parseInt(fromText)
	const end = fromText === '' || toText === '' ? size - 1 : Math.min(size - 1, parseInt(toText))
	if (start > end || start >= size) {
		return { unsatisfiable: true }
	}
	return { start, end }
}

// The file is served exactly as it sits on disk. Rotation and zoom are the
// client's job now, so the same bytes serve every view of a picture and the
// browser cache gets a hit instead of this route re-rendering the image.
//
// Videos go out a piece at a time and answer range requests: the browser asks
// for the start of the file before it will play anything, and asks for a piece
// in the middle when the viewer seeks. Reading a whole video into memory to
// answer each of those would be a poor trade.
export async function GET(request, props) {
	const { searchParams } = new URL(request.url)
	const urlText = searchParams.get('dir') ?? ''
	const url = decodeURI(urlText)

	const { params } = props

	const { img } = params

	if (!img) {
		return NextResponse.json({ error: 'Image name is required' }, { status: 400 })
	}

	const imagePath = path.join(url, img)

	if (!fs.existsSync(imagePath)) {
		const m = 'Image not found: ' + imagePath
		console.log(m)
		return NextResponse.json({ error: m }, { status: 404 })
	}

	console.log('Load=' + imagePath)

	const contentType = fileToMimeType(imagePath)

	if (!isVideo(imagePath)) {
		return new NextResponse(fs.readFileSync(imagePath), {
			status: 200,
			headers: {
				"Content-Type": contentType
			}
		})
	}

	const size = fs.statSync(imagePath).size
	const range = parseRange(request.headers.get('range'), size)

	if (range && range.unsatisfiable) {
		return new NextResponse(null, {
			status: 416,
			headers: {
				"Content-Range": `bytes */${size}`
			}
		})
	}

	const start = range ? range.start : 0
	const end = range ? range.end : size - 1
	const stream = Readable.toWeb(fs.createReadStream(imagePath, { start, end }))

	return new NextResponse(stream, {
		status: range ? 206 : 200,
		headers: {
			"Content-Type": contentType,
			"Content-Length": String(end - start + 1),
			"Accept-Ranges": "bytes",
			...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {})
		}
	})
}
