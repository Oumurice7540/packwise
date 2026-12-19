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
