# Changelog

## 1.13.0

- Two versions of every stand, one printed and one cut from wood. The switch is
  under the price in the status bar and in the project panel. Each version keeps
  its own changes. The wooden one uses timber, plywood and shelf boards in sizes
  that shops sell, joined with wood screws and dowels.
- Trays with a rim can be made without a printer: a plywood floor, strips around
  it and pond liner inside. The room between the rims stays the same.
- Prices for both versions side by side, counted in whole rolls, lengths, sheets
  and boxes, together with what is actually used up. Every price can be changed,
  and printing can be counted as done at home or by a service.
- Cut list with a letter for each piece, how to divide the lengths, and guide
  steps for wood. All of it is in the PDF.
- Screws from two directions pass each other inside wooden posts.
- The picture on the first page of the PDF always shows the finished stand.

## 1.12.0

- Hooks for hanging plants on the posts, in three sizes. They are placed where
  the pot has room, and the plant's weight counts in the load on the post, the
  stability and the total. The check says how much each hook can hold.

## 1.11.0

- A shelf that sticks out can be carried without new posts: a beam in a groove
  near the free edge, held up by braces from the posts it already has. Beams
  just below the shelf are lifted so that it rests on them.
- Posts that pass through a plate at its edge get a notch and a supporting bolt.
  They used to run through the plate without being joined to it.

## 1.10.0

- Bearers: a beam along the underside of a plate that lies in a groove and rests
  on a cross beam at each end. Its own joints keep clear of the plate's seams.
- Beams can be pushed up into any plate to get a groove, and beams that lie
  across each other are screwed together from below.
- The check points out glued seams that hang free, and counts bearers in when
  it works out how much a plate bends.

## 1.9.0

- L-shaped shelf in the library. It copies the size of the L-shaped base, takes
  the place of a selected shelf and gets posts in the corners that lack one.

## 1.8.0

- A post that is made thicker grows inwards from the edge of its plate instead
  of sticking out. Stacked posts and beams follow.
- Dragged posts stop at the edge of the plate.
- Posts of different sizes line up along their outer sides as well.
- The check finds posts that stick out and moves them in with one tap.
- A beam too close to the end of a post can be moved clear with one tap.
- Long spans are only reported when the plate also bends noticeably.
- Long beams are cut so that the pieces lie straight on the print bed when they
  can. Pieces that only fit diagonally are turned in the exported files.

## 1.7.1

- Fixed the page crashing after a part was turned. A rounding error made the
  geometry kernel divide the same face for ever until the memory ran out.
- Turned parts keep exact poses, which closes small seams in their meshes.
- Graphics buffers are freed when a part is rebuilt. They used to pile up while
  a part was moved.
- Shapes are rebuilt when a drag pauses instead of at every step, the shape
  cache has a size limit, and idle workers are closed.
- If the browser does close the page, the next start uses simpler graphics, and
  after repeated crashes the project is not opened by itself.

## 1.7.0

- The check finds posts that stand a few millimetres out of line and straightens
  all of them with one tap. Stacked posts, beams and accessories follow.
- Labels in the 3D view no longer cover each other.

## 1.6.0

- Guide lines for posts: a green line and the distance to posts in line, and the
  error in millimetres to posts that nearly are. One tap corrects it.
- Posts snap in line with posts on the other side of the plate while dragging.

## 1.5.0

- L-shapes are described by the width of their arms, so making one longer no
  longer makes it wider. The closed corner stays where it is.
- The clear width between the rims can be typed in the inspector or in the 3D
  view, and so can the height including the rim.
- Each arm of an L is divided on its own, which gives fewer pieces.
- A thicker plate lifts what stands on it.

## 1.4.0

- Large plates are divided into fewer pieces. A 480 mm L-shaped tray now takes
  three instead of five, which leaves fewer seams to seal.
- Wall brackets, also offered as a repair when a stand tips easily.
- The building guide explains how to glue and seal divided parts.

## 1.3.0

- L-shaped plates with any corner open, and an L-shaped drip tray with one
  continuous rim. It replaces the plates on the floor and keeps the joints.
- Template for an L-shaped stand on such a tray.
- Reminds you to seal the seams of trays that are printed in pieces.

## 1.2.0

- Bottom plate with a drip rim: watertight, with ridges under the pot and a wall
  around every post that keeps water away from the screws. Replaces the plate on
  the floor and keeps the joints.
- A banner offers the new version when one has been published.

## 1.1.0

- Building guide: every step in 3D with part numbers, fasteners and instructions,
  also included in the PDF with a picture per step.
- Part numbers engraved on hidden faces of the exported parts, and used in file
  names, the print list and the guide.
- Remove button next to the view cube, and a clearer look for selected parts.
- Finds beams that are only held at one end.
- Works offline after the first visit.

## 1.0.0

First public version.

- 3D editor with move, rotate and resize handles, snapping, linked plates and
  posts, editable dimensions, measuring, exploded view and x-ray.
- Library with plates, posts, beams, couplings, brackets, braces, spacers, feet,
  LED mounts and cable clips, plus templates for straight, stepped, L, U and
  corner stands.
- Automatic joints: tenon, dovetail, screw, heat-set insert, snap-fit and pin.
- Own solid modelling kernel with watertight output, in web workers.
- Division of large plates and long bars to fit the print bed.
- Structural check with load paths, spans, creep, buckling, stability and
  suggested repairs.
- Specification as text, JSON, CSV and PDF. STL per part, assembled or as ZIP.
- Local projects with autosave, versions and project files. Works offline.
