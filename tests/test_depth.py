import base64
import unittest
from pathlib import Path
import cv2
import numpy as np
import depth


@unittest.skipUnless(depth.MODEL.exists(), "run a depth example to install ONNX weights")
class DepthTest(unittest.TestCase):
    def test_real_inference(self):
        image = cv2.imread(str(Path(__file__).with_name("coffee.png")))
        data = depth.infer(image)
        near = np.frombuffer(base64.b64decode(data['near']), np.uint8)
        self.assertEqual(data["units"],"relative")
        self.assertEqual(len(near),data["width"]*data["height"])
        self.assertGreater(near.std(),15)
