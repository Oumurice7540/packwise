import unittest
import numpy as np
import cv2
from calibration import calibrate, BOARD, corners


class CalibrationTests(unittest.TestCase):
    def test_intrinsics(self):
        k = np.float64([[640,0,480],[0,640,270],[0,0,1]])
        views = [cv2.projectPoints(BOARD, np.float64([x,y,0.05]),
                 np.float64([-4,-2,14]), k, None)[0][:,0,:] for x,y in
                 [(.2,.1),(-.2,.3),(-.25,-.1),(.2,.3),(.15,-.2),(.35,-.15)]]
        result = calibrate((960,540),views)
        np.testing.assert_allclose(result['k'],k,atol=.1)
        with self.assertRaises(ValueError):
            calibrate((960,540),views[:2])

    def test_board(self):
        pattern = (np.indices((7,10)).sum(axis=0)%2).astype('uint8')*255
        board = np.pad(cv2.resize(pattern,(500,350),interpolation=0),50,constant_values=255)
        self.assertEqual(len(corners(cv2.cvtColor(board,cv2.COLOR_GRAY2BGR))['points']),54)
