"""Walls drawn as two lines: which lines belong together, and how far they go."""
from __future__ import annotations

import math
import cv2
import numpy as np


def _paired_edge_stroke_width(ink, xs, ys, nx, ny, radius):
    """Measure contiguous ink across an edge, not a thick wire's thin rim."""
    offsets = np.arange(-radius, radius + 1)
    px = np.rint(xs[:, None] + nx * offsets).astype(int)
    py = np.rint(ys[:, None] + ny * offsets).astype(int)
    height, width = ink.shape
    valid = (px >= 0) & (px < width) & (py >= 0) & (py < height)
    profiles = valid & (ink[np.clip(py, 0, height - 1), np.clip(px, 0, width - 1)] > 0)
    widths = []
    for profile in profiles:
        center = next((r for r in (radius, radius - 1, radius + 1) if profile[r]), None)
        if center is None:
            continue
        left = right = center
        while left > 0 and profile[left - 1]:
            left -= 1
        while right < radius * 2 and profile[right + 1]:
            right += 1
        widths.append(right - left + 1)
    return float(np.median(widths)) if widths else 0.0


def _without_detached_enclosing_bands(pairs):
    """Exclude paired frame rules only when they bracket a joined wall network.

    Disconnection alone is insufficient: preserve isolated walls, parallel
    partitions, and any band with an observed perpendicular wall junction.
    Projections along each band keep this evidence independent of page rotation.
    """
    # A dense drawing may offer thousands of overlapping pair hypotheses. Keep
    # this optional enclosure check bounded and retain evidence on budget exit.
    if len(pairs) > 512:
        return pairs
    geometry = []
    for (start, end), thickness in pairs:
        start, end = np.asarray(start, dtype=float), np.asarray(end, dtype=float)
        length = float(np.linalg.norm(end - start))
        geometry.append((start, end, (end - start) / length, thickness))
    joined = set()
    for index, (start, end, direction, thickness) in enumerate(geometry):
        for other in range(index + 1, len(geometry)):
            a, b, transverse, other_thickness = geometry[other]
            if abs(float(direction @ transverse)) > .5:
                continue
            tolerance = (thickness + other_thickness) / 2 + 2
            # An endpoint meeting the body of the other band is an L/T junction.
            for point, origin, finish, axis in ((start, a, b, transverse), (end, a, b, transverse),
                                               (a, start, end, direction), (b, start, end, direction)):
                delta = point - origin
                projection = float(delta @ axis)
                distance = abs(float(delta[0] * axis[1] - delta[1] * axis[0]))
                if distance <= tolerance and -tolerance <= projection <= np.linalg.norm(finish - origin) + tolerance:
                    joined.update((index, other))
                    break
    if len(joined) < 4:
        return pairs
    network = np.asarray([point for index in joined for point in geometry[index][:2]])
    rejected = set()
    for index, (start, end, direction, thickness) in enumerate(geometry):
        if index in joined:
            continue
        normal = np.array([-direction[1], direction[0]])
        along, across = network @ direction, network @ normal
        lo, hi = float(along.min()), float(along.max())
        low, high = float(across.min()), float(across.max())
        margin = thickness + 2
        span = sorted((float(start @ direction), float(end @ direction)))
        side = float(((start + end) / 2) @ normal)
        if span[0] > lo + margin or span[1] < hi - margin:
            continue
        if not (side < low - margin or side > high + margin):
            continue
        for other, (a, b, axis, other_thickness) in enumerate(geometry):
            if other == index or other in joined or abs(float(direction @ axis)) < math.cos(math.radians(2)):
                continue
            other_span = sorted((float(a @ direction), float(b @ direction)))
            other_side = float(((a + b) / 2) @ normal)
            if (other_span[0] <= lo + other_thickness + 2 and other_span[1] >= hi - other_thickness - 2
                    and ((side < low - margin and other_side > high + other_thickness + 2)
                         or (side > high + margin and other_side < low - other_thickness - 2))):
                rejected.update((index, other))
    return [pair for index, pair in enumerate(pairs) if index not in rejected]


def _recover_paired_band_ends(pairs, ink, continuity_ink, minimum):
    """Recover an established band from observed mates, never project through air."""
    if len(pairs) > 512:
        return []
    height, width = ink.shape
    limit = max(2, round(min(width, height) * .15))
    nearby = cv2.dilate(ink, np.ones((3, 3), dtype=np.uint8))
    continuity_nearby = (cv2.dilate(continuity_ink, np.ones((3, 3), dtype=np.uint8))
                         if continuity_ink is not None else None)
    geometry = []
    for (start, end), thickness in pairs:
        start, end = np.asarray(start, dtype=float), np.asarray(end, dtype=float)
        length = float(np.linalg.norm(end-start))
        if length > 0:
            geometry.append((start, end, (end-start)/length, thickness, length))
    recovered = []
    for start, end, axis, thickness, length in geometry:
        normal = np.array([-axis[1], axis[0]])
        edge_offset = (thickness-1)/2
        for origin, direction in ((start,-1), (end,1)):
            # One surviving outline is sufficient only between two already
            # established collinear bands of the same observed width.
            brackets = []
            for a,b,other_axis,other_thickness,other_length in geometry:
                if (other_length < minimum or abs(float(axis @ other_axis)) < math.cos(math.radians(2))
                        or abs(thickness-other_thickness) > max(1,thickness*.25)
                        or max(abs(float((a-start) @ normal)),abs(float((b-start) @ normal))) > max(1,thickness*.2)):
                    continue
                projections = sorted((float((a-origin) @ axis)*direction,
                                      float((b-origin) @ axis)*direction))
                if 0 < projections[0] <= limit:
                    brackets.append(projections[0])
            bracket = min(brackets) if brackets else 0
            last = origin
            for step in range(1,limit+1):
                point = origin + axis*direction*step
                edges = [np.rint(point+normal*side*edge_offset).astype(int) for side in (-1,1)]
                center = np.rint(point).astype(int)
                if any(not (0 <= p[0] < width and 0 <= p[1] < height) for p in (*edges,center)):
                    break
                primary = [bool(nearby[p[1],p[0]]) for p in edges]
                primary_cavity = ink[center[1],center[0]] == 0
                paired = all(primary) and primary_cavity
                bracketed_mate = bracket and step <= math.ceil(bracket) and any(primary) and primary_cavity
                faint_pair = (continuity_nearby is not None
                              and all(continuity_nearby[p[1],p[0]] for p in edges)
                              and continuity_ink[center[1],center[0]] == 0)
                if not (paired or bracketed_mate or faint_pair):
                    break
                last = point
            if float(np.linalg.norm(last-origin)) > 1:
                recovered.append(((tuple(np.rint(origin).astype(int)),tuple(np.rint(last).astype(int))),thickness))
    return recovered


def _has_repeated_band_ties(pair, ink, minimum):
    """Original transverse ties distinguish a subdivided hollow band from bars.

    Require three separated ties distributed across a long narrow band. Two
    end caps of a glyph/bundle, closing-created ink and missing mates cannot
    qualify. This remains geometric evidence, not architectural approval.
    """
    (a, b), thickness = pair
    length = math.dist(a, b)
    if length < max(minimum * 2, min(ink.shape) * .14) or length < thickness * 12:
        return False
    axis = (np.asarray(b, float) - a) / length
    normal = np.array([-axis[1], axis[0]])
    along = np.arange(math.ceil(length) + 1)
    across = np.linspace(-(thickness-1)*.35, (thickness-1)*.35,
                         max(3, min(64, math.ceil(thickness))))
    points = np.asarray(a)[None,None,:] + along[:,None,None]*axis + across[None,:,None]*normal
    xy = np.rint(points).astype(int)
    valid = ((xy[:,:,0]>=0)&(xy[:,:,0]<ink.shape[1])
             &(xy[:,:,1]>=0)&(xy[:,:,1]<ink.shape[0]))
    if not valid.all():
        return False
    tied = np.mean(ink[xy[:,:,1],xy[:,:,0]]>0,axis=1) >= .85
    rows = np.flatnonzero(tied)
    if not rows.size:
        return False
    clusters = np.split(rows,np.flatnonzero(np.diff(rows)>1)+1)
    positions = [float(np.mean(cluster)) for cluster in clusters]
    separated = []
    for position in positions:
        if not separated or position-separated[-1] >= max(minimum,thickness*3):
            separated.append(position)
    return len(separated)>=3 and separated[-1]-separated[0]>=length*.6


def _has_tied_axis_band(lines, ink, minimum):
    """Qualify supplemental voting before changing the established scan path."""
    maximum = min(64,max(4,min(ink.shape)*.03))
    directions = set()
    for index,(x1,y1,x2,y2) in enumerate(lines):
        horizontal = y1 == y2
        if horizontal in directions:
            continue
        if not horizontal and x1 != x2:
            continue
        for ax,ay,bx,by in lines[index+1:]:
            if horizontal and ay == by:
                separation = abs(ay-y1)
                lo,hi = max(x1,ax),min(x2,bx)
                pair = (((lo,(y1+ay)/2),(hi,(y1+ay)/2)),separation+1)
            elif not horizontal and ax == bx:
                separation = abs(ax-x1)
                lo,hi = max(y1,ay),min(y2,by)
                pair = ((((x1+ax)/2,lo),((x1+ax)/2,hi)),separation+1)
            else:
                continue
            if not (2<=separation<=maximum and hi-lo>=max(minimum*2,min(ink.shape)*.14)):
                continue
            # A dashed centre/datum may be sampled as either two or three bars
            # after resizing. Qualify the actual white side cavities and ties,
            # not the number of bars surviving a fixed sampling phase.
            samples=np.linspace(lo+1,hi-1,64)
            if horizontal:
                px,qx=samples,samples;py=np.full(64,y1);qy=np.full(64,ay)
            else:
                px=np.full(64,x1);qx=np.full(64,ax);py,qy=samples,samples
            if (_has_observed_side_cavities(ink,px,py,qx,qy)
                    and _has_repeated_band_ties(pair,ink,minimum)):
                directions.add(horizontal)
                if len(directions)==2:
                    return True
                break
    return False


def _has_observed_side_cavities(ink,px,py,qx,qy):
    """White original pixels on both interior sides despite raster jitter."""
    support = []
    for fractions in ((1/4,1/3,5/12),(7/12,2/3,3/4)):
        white = np.zeros(px.shape,dtype=bool)
        for fraction in fractions:
            ix = np.rint(px+(qx-px)*fraction).astype(int)
            iy = np.rint(py+(qy-py)*fraction).astype(int)
            white |= ink[iy,ix]==0
        support.append(float(np.mean(white)))
    return min(support) >= .45 and max(support) >= .8


def _extend_observed_pair(pair,nearby_ink):
    """Follow both observed mates, stopping at the first unsupported raster step."""
    (start,end),thickness = pair
    start,end = np.asarray(start,dtype=float),np.asarray(end,dtype=float)
    axis = (end-start)/np.linalg.norm(end-start)
    normal = np.array([-axis[1],axis[0]])
    height,width = nearby_ink.shape
    steps = np.arange(1,math.ceil(math.hypot(width,height))+1)
    endpoints = []
    for origin,direction in ((start,-1),(end,1)):
        points = origin[None,:]+steps[:,None]*direction*axis
        supported = np.ones(steps.shape,dtype=bool)
        for side in (-1,1):
            edges = np.rint(points+normal*side*(thickness-1)/2).astype(int)
            xs,ys = edges[:,0],edges[:,1]
            valid = (xs>=0)&(xs<width)&(ys>=0)&(ys<height)
            supported &= valid & (nearby_ink[np.clip(ys,0,height-1),np.clip(xs,0,width-1)]>0)
        stops = np.flatnonzero(~supported)
        last = int(stops[0]) if stops.size else len(steps)
        endpoints.append(tuple(np.rint(origin+last*direction*axis).astype(int)))
    return (tuple(endpoints),thickness)


def _has_two_observed_wall_junctions(pair, supports, minimum_span, *, minimum_support_span=None):
    """Both endpoints must meet independently established transverse wall bands."""
    if len(supports) > 512:
        return False
    (start,end),thickness = pair
    start,end = np.asarray(start,dtype=float),np.asarray(end,dtype=float)
    length = float(np.linalg.norm(end-start))
    if length < minimum_span:
        return False
    axis = (end-start)/length
    support_span = minimum_span if minimum_support_span is None else minimum_support_span
    joined = [False,False]
    for (a,b),other_thickness in supports:
        a,b = np.asarray(a,dtype=float),np.asarray(b,dtype=float)
        other_length = float(np.linalg.norm(b-a))
        if other_length < support_span:
            continue
        transverse = (b-a)/other_length
        if abs(float(axis @ transverse)) > .2:
            continue
        tolerance = (thickness+other_thickness)/2+2
        for index,point in enumerate((start,end)):
            delta = point-a
            projection = float(delta @ transverse)
            distance = abs(float(delta[0]*transverse[1]-delta[1]*transverse[0]))
            if distance <= tolerance and -tolerance <= projection <= other_length+tolerance:
                joined[index] = True
        if all(joined):
            return True
    return False


def _recover_junction_backed_bands(candidates, supports, minimum_span, minimum_support_span):
    """Two anchored waves; unsupported bands cannot mutually approve a corner."""
    remaining = list(dict.fromkeys(candidates))
    recovered = []
    if len(remaining) > 512 or len(supports) > 512:
        return recovered
    for _ in range(2):
        established = tuple(supports) + tuple(recovered)
        accepted = [pair for pair in remaining if _has_two_observed_wall_junctions(
            pair, established, minimum_span, minimum_support_span=minimum_support_span)]
        if not accepted:
            break
        # Assess the whole wave before adding supports: iteration order cannot
        # let two initially unsupported hypotheses validate each other.
        recovered.extend(accepted)
        accepted_set = set(accepted)
        remaining = [pair for pair in remaining if pair not in accepted_set]
    return recovered


def _bracketed_pair_hypotheses(segments, minimum, maximum_gap, limit):
    """Bound hypotheses from existing compatible fragment ends, not new ink."""
    hypotheses = []
    for first in segments:
        a,b = np.asarray(first[:2],dtype=float),np.asarray(first[2:4],dtype=float)
        span = float(np.linalg.norm(b-a))
        if span < minimum:
            continue
        axis = (b-a)/span
        normal = np.array([-axis[1],axis[0]])
        for second in segments:
            c,d = np.asarray(second[:2],dtype=float),np.asarray(second[2:4],dtype=float)
            other_span = float(np.linalg.norm(d-c))
            band_width = (first[4]+second[4])/2
            if (other_span < minimum or abs(float(axis @ ((d-c)/other_span))) < math.cos(math.radians(2))
                    or abs(first[4]-second[4]) > max(2,band_width*.3)
                    or max(abs(float((p-a) @ normal)) for p in (c,d)) > max(2,band_width*.3)):
                continue
            if float((c-a) @ axis) > float((d-a) @ axis):
                c,d = d,c
            gap = float((c-b) @ axis)
            if not max(minimum,band_width*6) <= gap <= maximum_gap:
                continue
            hypotheses.append(((tuple(map(int,b)),tuple(map(int,c))),band_width))
            if len(hypotheses) >= limit:
                return hypotheses
    return hypotheses


def _recover_bracketed_paired_gaps(segments, pairs, ink, minimum, *, accept_merge=None):
    """Join existing wall fragments only where both observed mates survive.

    This cannot seed a wall, extend an unbracketed end, alter global Hough votes,
    or cross a step where both outlines disappear at a doorway. Thick column
    intersections retain both mate positions and can stay within one wall.
    """
    if len(pairs) > 512 or len(segments) > 512:
        return segments
    height, width = ink.shape
    maximum_gap = min(width, height) * .4
    nearby = cv2.dilate(ink, np.ones((3, 3), dtype=np.uint8))
    result = list(segments)
    candidates = list(dict.fromkeys(pairs))
    if len(candidates) < 512:
        candidates.extend(_bracketed_pair_hypotheses(segments, minimum, maximum_gap,
                                                    min(128,512-len(candidates))))
    for (start, end), band_width in dict.fromkeys(candidates):
        origin = np.asarray(start, dtype=float)
        delta = np.asarray(end, dtype=float)-origin
        length = float(np.linalg.norm(delta))
        if length < minimum or band_width < 3 or length < band_width*6:
            continue
        axis = delta/length
        normal = np.array([-axis[1], axis[0]])
        related = []
        for index, segment in enumerate(result):
            a, b = np.asarray(segment[:2], dtype=float), np.asarray(segment[2:4], dtype=float)
            span = float(np.linalg.norm(b-a))
            if (span < minimum or abs(float(axis @ ((b-a)/span))) < math.cos(math.radians(2))
                    or abs(segment[4]-band_width) > max(2,band_width*.3)
                    or max(abs(float((p-origin) @ normal)) for p in (a,b)) > max(2,band_width*.3)):
                continue
            low, high = float((a-origin) @ axis), float((b-origin) @ axis)
            if low > high:
                a,b,low,high = b,a,high,low
            related.append((low,high,index,a,b))
        related.sort(key=lambda row: (row[0],row[1],row[2]))
        for first, second in zip(related, related[1:]):
            low, high = first[1], second[0]
            gap = high-low
            if (not 1 < gap <= maximum_gap
                    or min(length,high)-max(0,low) < minimum):
                continue
            a,b = first[4],second[3]
            steps = np.linspace(0,1,max(2,math.ceil(np.linalg.norm(b-a))+1))
            points = a[None,:]+steps[:,None]*(b-a)
            supported = np.ones(steps.shape,dtype=bool)
            for side in (-1,1):
                edges = np.rint(points+normal*side*(band_width-1)/2).astype(int)
                xs,ys = edges[:,0],edges[:,1]
                valid = (xs>=0)&(xs<width)&(ys>=0)&(ys<height)
                supported &= valid & (nearby[np.clip(ys,0,height-1),np.clip(xs,0,width-1)]>0)
            if not supported.all():
                continue
            # The two sides of a single filled wire are insufficient. Original
            # white cavity evidence must survive over the recovered interval;
            # occasional column intersections may occupy its center.
            center = np.rint(points).astype(int)
            left,right = points-normal*(band_width-1)/2,points+normal*(band_width-1)/2
            if (np.mean(ink[center[:,1],center[:,0]]==0) < .45
                    or not _has_observed_side_cavities(ink,left[:,0],left[:,1],right[:,0],right[:,1])):
                continue
            begin, finish = first[3], second[4]
            merged = (*map(int,begin),*map(int,finish),max(result[first[2]][4],result[second[2]][4]))
            if accept_merge is not None and not accept_merge(merged):
                # A longer band may reveal grid/glyph evidence unavailable on
                # short fragments. Preserve both accepted anchors on rejection.
                continue
            result = [row for index,row in enumerate(result) if index not in (first[2],second[2])]+[merged]
            # Rebuild indices on the next distinct observed pair; stale indices
            # must never remove an unrelated candidate after this replacement.
            break
    return result
