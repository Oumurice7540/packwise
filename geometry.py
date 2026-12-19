"""Planar measurements and marker-defined box registration, in image coordinates."""
import cv2
import numpy as np

DICT = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
UNIT = np.float32([[0,0],[1,0],[1,1],[0,1]])


def markers(gray):
    config = cv2.aruco.DetectorParameters()
    config.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_SUBPIX
    corners, ids, _ = cv2.aruco.ArucoDetector(DICT, config).detectMarkers(gray)
    if ids is None:
        return {}
    found = {}
    for i, quad in zip(ids.ravel(), corners):
        if int(i) in found:
            return {}
        found[int(i)] = quad[0]
    return found


def outlines(gray, tags):
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5,5), 0), 35, 95)
    for quad in tags.values():
        cv2.fillConvexPoly(edges, quad.astype(np.int32), 0)
        cv2.polylines(edges, [quad.astype(np.int32)], True, 0, 9)
    edges = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, np.ones((5,5),np.uint8))
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    h,w = gray.shape
    for contour in sorted(contours, key=cv2.contourArea, reverse=True):
        if cv2.contourArea(contour) < 0.005*w*h:
            break
        x,y,a,b = cv2.boundingRect(contour)
        if any(cv2.pointPolygonTest(contour,tuple(q.mean(axis=0)),False)>=0 for q in tags.values()):
            continue
        if x>1 and y>1 and x+a<w-1 and y+b<h-1:
            yield contour


def analyze(image, mode, registration=None):
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    tags = markers(gray)
    if mode == 'ar':
        if not all(i in tags for i in range(1,5)):
            return dict(error="請讓 1～4 號標記完整入鏡，從左上角順時針排列。")
        quads = [tags[i] for i in range(1,5)]
        center = np.mean(quads, axis=(0,1))
        rim = np.float32([q[np.argmin(np.linalg.norm(q-center,axis=1))] for q in quads])
        if not cv2.isContourConvex(rim) or cv2.contourArea(rim,oriented=True)<gray.size*.06:
            return dict(error="請靠近箱口，確認四角順序與視角。")
        matrix = cv2.getPerspectiveTransform(rim, UNIT*500)
        plane = cv2.warpPerspective(gray,matrix,(500,500))
        # Ignore the rim and detect isolated footprints on the rectified plane.
        objects = []
        for contour in outlines(plane[10:-10,10:-10], {}):
            x,y,w,h = cv2.boundingRect(contour)
            if w*h<500*500*.92:
                objects.append([(x+10)/500,(y+10)/500,w/500,h/500])
        result=dict(transform=np.linalg.inv(matrix).tolist(), objects=objects)
        if registration:
            from calibration import register
            result["pose"]=register(rim,tags.get(0),registration["box"],registration["camera"],gray.shape[::-1])
        return result

    if 0 not in tags:
        return dict(error="找不到 0 號標記，請讓完整黑框與白邊入鏡。")
    quad = tags[0]
    sides = np.linalg.norm(quad-np.roll(quad,1,axis=0),axis=1)
    if sides.min()<50 or sides.max()>1.12*sides.min():
        return dict(error="請靠近 0 號標記並將鏡頭對正量測面。")
    contour = next(outlines(gray,tags), None)
    if contour is None:
        return dict(error="找不到獨立輪廓，請使用素色背景並將商品與標記分開。")
    # Near-normal view: one scale avoids amplifying small corner errors at distance.
    rect = cv2.minAreaRect(contour)
    corners = cv2.boxPoints(rect)
    vectors = np.diff(corners, axis=0)[:2]
    lengths = np.linalg.norm(vectors,axis=1)*5/sides.mean()
    if not np.all(lengths>=0.1):
        return dict(error="輪廓過小，請靠近商品。")
    vertical = int(np.argmax(np.abs(vectors[:,1])/lengths))
    return dict(size=[round(float(lengths[1-vertical]),1),round(float(lengths[vertical]),1)],
                marker=quad.tolist(), corners=corners.tolist(),
                contour=cv2.approxPolyDP(contour,2,True).reshape(-1,2).tolist())


def example(mode):
    image = np.full((540,900),245,np.uint8)
    def stamp(i,x,y,n):
        image[y:y+n,x:x+n] = cv2.aruco.generateImageMarker(DICT,i,n)
    if mode == "ar":
        for i,(x,y) in enumerate([(70,20),(758,20),(758,448),(70,448)],1):
            stamp(i,x,y,72)
        cv2.rectangle(image,(142,92),(758,448),140,4)
        cv2.rectangle(image,(232,148),(612,382),80,-1)
    else:
        stamp(0,100,200,140)
        cv2.rectangle(image,(340,130),(760,410 if mode=="top" else 270),80,-1)
    return cv2.imencode(".png",image)[1].tobytes()
