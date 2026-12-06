# Next Slide Show

Web based slide show which allows clients to resize, rotate, source images and remember client viewport of the picture.

Web site which starts with a "Load" page. The load page gets an absolute
file path from the user. The file is a slide show configuration file
which displays a series of files in a particular way.

Currently the slideshow only works with images but I hope to expand to render video files with similar rules.

## Tech stack

JavaScript, NextJS 14.1, React 18, Bootstrap 5.3

## Display modes

Each image file can be displayed in 2 modes: stretched so the image is 100% of the page width or no zooming.
When images are not stretched they are can be zoomed in to.
Clicking on the image switches between these modes.
Dragging the image moves the viewport, as do the browser's scroll bars.

## Image Control Panel

This panel lets you manipulate the image view and hop around the series.
The view of the image can be rotated, scaled or the viewport may be changed.

### Duplication

A referrence to an file may be duplicated so that it may have different settings.

## Configuraton File

A slide show configuration (json) file describes how to display the images in this folder. It's name is in the format cfg-*.json.

```
{
    "cfg": {                                // Initial configurataion in some cases used to build "list" attribute
        "from": 161,
        "to": 1,
        "padding": 0,
        "pattern": "",
        "dir": "/path/to/img-folder"        // Path to folder where this cfg file is
    },
    "list": [                                // One entry per file in folder
        {
            "src": "Red-Arrows-12-001.jpg",  // Filename
            "fav": true                      // Is in the favourites sub-list
            "inc": false,                    // Include in slideshow
            "cfg": {                         // Configuration of picture
                "style": false,              // false is no style on picture, true is picture is forced to be width of screen
                "widthPercent": 100,         // Magification
                "rotate": 270,               // Rotation
                "scroll": {                  // Client widnow scroll
                    "t": 0,                  // css top
                    "l": 0                   // css left
                }
            }
        }
    ]
    "admin": {
        "version": 3,                           // version of file
        "updated": "2025-07-21T00:55:10.554Z",  // updated time
        "created": "2025-07-20T04:07:38.135Z",  // created time
        "filename": "/path/to/img-folder/cfg-red-arrows-01.json"  // This configurations absolute folder
    }
}
```

## Save

All the changes are kept at the front end until the user want to save them.
Auto save coming soon.
