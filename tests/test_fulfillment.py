import unittest
from server import in_box, sample
from detector import cv2, np
import zxingcpp


class FulfillmentTests(unittest.TestCase):
    def test_in_box_detection_centers(self):
        inside = {"box":[150,120,20,20]}
        outside = {"box":[10,10,30,30]}
        transform = [[1,0,100],[0,1,100],[0,0,1]]
        self.assertEqual(in_box([outside,inside],transform),[inside])

    def test_barcode(self):
        png = sample("barcode").body
        image = cv2.imdecode(np.frombuffer(png,np.uint8),1)
        self.assertEqual(zxingcpp.read_barcodes(image)[0].text,"PW-001")
