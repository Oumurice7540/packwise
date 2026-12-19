"""Pinhole intrinsics from a planar 9 x 6 inner-corner board."""
import cv2
import numpy as np

GRID = (9, 6)
BOARD = np.float32([[x, y, 0] for y in range(6) for x in range(9)])


def corners(image):
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    found, pts = cv2.findChessboardCornersSB(gray, GRID)
    if not found:
        return {"error": "請讓整張棋盤含白邊入鏡，並確認對焦。"}
    return {"points": pts.reshape(-1, 2).tolist(), "size": list(gray.shape[::-1])}


def calibrate(size, samples):
    points = np.asarray(samples, np.float32)
    if not (6 <= len(points) <= 18 and points.shape[1:] == (54,2)
            and np.isfinite(points).all() and 0 <= points.min()
            and (points < size).all() and 64 <= min(size) <= max(size) <= 1920):
        raise ValueError("請提供同一解析度的 6～18 組棋盤角點。")
    rms, k, d, _, _ = cv2.calibrateCamera(
        [BOARD]*len(points), list(points), tuple(size), None, None,
        flags=cv2.CALIB_FIX_K3 | cv2.CALIB_ZERO_TANGENT_DIST)
    if not (0 <= rms < 1.5 and .2*max(size) < k[0,0] < 4*max(size)
            and .8 < k[0,0]/k[1,1] < 1.25 and np.isfinite(d).all()
            and (abs(k[:2,2]/size-.5) < .25).all()):
        raise ValueError("校正不穩定，請改變棋盤位置與傾角重新取樣。")
    return dict(size=size, k=k.tolist(), d=d.ravel().tolist(), rms=round(rms,3))


def pose(xyz, pixels, k, d):
    ok, r, t = cv2.solvePnP(np.float64(xyz), np.float64(pixels), k, d,
                          flags=cv2.SOLVEPNP_ITERATIVE)
    if not ok or t[2,0] <= 0:
        return None
    rot = cv2.Rodrigues(r)[0]
    predicted = cv2.projectPoints(np.float64(xyz),r,t,k,d)[0][:,0]
    error = np.linalg.norm(predicted-pixels,axis=1).max()
    if not np.isfinite(error) or error>3:
        return None
    return rot, t.ravel()


def register(rim, tag, box, profile, size):
    """Rim origin is the upper left. Positive camera-space board Z goes down into box."""
    if not profile or profile.get("size") != list(size):
        return None
    k,d = np.float64(profile['k']), np.float64(profile['d'])
    if k.shape!=(3,3) or d.shape!=(5,) or not np.isfinite(k).all() or not np.isfinite(d).all():
        return None
    w,h,depth = box
    if not all(1<=x<=200 for x in box):
        return None
    base=pose([[0,0,0],[w,0,0],[w,h,0],[0,h,0]],rim,k,d)
    if base is None:
        return None
    rot,t=base
    if rot[2,2]<.3:
        return None
    result=dict(box=box,r=rot.tolist(),t=t.tolist(),k=k.tolist(),d=d.tolist())
    # A separate 5 cm tag centered flat on the product measures the top plane.
    if tag is None or np.linalg.norm(tag-np.roll(tag,1,axis=0),axis=1).min()<40:
        return result
    top=pose([[-2.5,-2.5,0],[2.5,-2.5,0],[2.5,2.5,0],[-2.5,2.5,0]],tag,k,d)
    if top is not None and top[0][:,2]@rot[:,2]>.96:
        x,y,z=rot.T@(top[1]-t)
        if 0<=x<=w and 0<=y<=h and 0<=z<=depth:
            result['observed']=[float(x),float(y),float(depth-z)]
    return result
