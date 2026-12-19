import unittest
import cv2
import numpy as np
from calibration import register


class PoseTest(unittest.TestCase):
    def test_known_geometry(self):
        k=np.float64([[720,0,480],[0,720,270],[0,0,1]])
        cal=dict(size=[960,540],k=k.tolist(),d=[0]*5)
        def project(points):
            return cv2.projectPoints(np.float64(points),np.float64([.1,-.1,0]),np.float64([-20,-15,55]),k,None)[0].reshape(-1,2)
        rim=project([[0,0,0],[40,0,0],[40,30,0],[0,30,0]])
        tag=project([[10,12,10],[15,12,10],[15,17,10],[10,17,10]])
        def read(t,c):
            return register(rim,t,[40,30,24],c,(960,540))
        np.testing.assert_allclose(read(tag,cal)['observed'],[12.5,14.5,14],atol=.01)
        self.assertNotIn('observed',read(None,cal))
        self.assertIsNone(read(tag,None))
        self.assertIsNone(read(tag,dict(cal,size=[320,180])))
