import unittest
import cv2
import numpy as np
from geometry import analyze, example


def scene(mode):
    return cv2.imdecode(np.frombuffer(example(mode),np.uint8),1)


class GeometryTests(unittest.TestCase):
    def test_scaled_dimensions(self):
        for mode,h in [('top',10),('side',5)]:
            image = cv2.resize(scene(mode),None,fx=.7,fy=.7)
            size = analyze(image,mode)['size']
            np.testing.assert_allclose(size,[15,h],atol=.2)

    def test_missing_or_duplicate_markers(self):
        image = scene('top')
        image[:]=255
        self.assertIn('error',analyze(image,'top'))
        self.assertIn('error',analyze(np.vstack([scene('top')]*2),'top'))
        self.assertIn('error',analyze(scene('ar')[:400],'ar'))

    def test_ar_registration(self):
        result = analyze(scene('ar'),'ar')
        np.testing.assert_allclose(result['objects'][0],[.146,.158,.618,.66],atol=.02)
        np.testing.assert_allclose(np.array(result['transform'])[:2,2],[142,92],atol=2)

    def test_marker_paper_is_not_a_product(self):
        image = scene('top')
        image[:,300:]=245
        cv2.rectangle(image,(78,180),(260,360),(0,0,0),2)
        self.assertIn('error',analyze(image,'top'))
