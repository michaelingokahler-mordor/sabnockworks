import unittest
from unittest.mock import Mock, call, patch

import check


class MonitorTests(unittest.TestCase):
    @patch('check.http.client.HTTPSConnection')
    def test_connection_timeouts(self, connection):
        response = connection.return_value.getresponse.return_value
        response.status = 404
        response.getheader.return_value = None
        for path, kind, seconds in [('album.zip', 'file', 60), ('book.pdf', 'file', 30),
                                    ('audio.mp3?v=2', 'file', 45), ('', 'page', 15),
                                    ('', 'redirect', 15)]:
            with self.subTest(path=path, kind=kind):
                with self.assertRaisesRegex(ValueError, '404'):
                    check.probe(check.ROOT + path, kind)
                self.assertEqual(connection.call_args.kwargs['timeout'], seconds)
        connection.return_value.sock.getpeercert.return_value = {'notAfter': 'Mar 18 07:24:01 2027 GMT'}
        check.expiry(check.HOST)
        self.assertEqual(connection.call_args.kwargs['timeout'], 12)

    @patch('check.time.sleep')
    def test_timeout_recovery(self, sleep):
        probe = Mock(side_effect=[TimeoutError(), TimeoutError(), 'HTTP 206'])
        self.assertEqual(check.with_retries(True, probe), 'HTTP 206')
        self.assertEqual(sleep.call_args_list, [call(30), call(60)])

    @patch('check.time.sleep')
    def test_persistent_download_timeout(self, sleep):
        probe = Mock(side_effect=TimeoutError('timed out'))
        with self.assertRaisesRegex(TimeoutError, 'timed out'):
            check.with_retries(True, probe)
        self.assertEqual(probe.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(30), call(60)])

    @patch('check.time.sleep')
    def test_regular_errors(self, sleep):
        for download, error in [(True, ValueError('HTTP 404')), (True, ValueError('HTTP 526')),
                                (False, TimeoutError()), (False, ValueError('HTTP 526'))]:
            sleep.reset_mock()
            probe = Mock(side_effect=error)
            with self.assertRaises(type(error)):
                check.with_retries(download, probe)
            self.assertEqual(probe.call_count, 2)
            sleep.assert_called_once_with(20)

    @patch('check.time.sleep')
    def test_mixed_errors(self, sleep):
        for first, second, delay in [(TimeoutError(), ValueError('HTTP 404'), 30),
                                     (ValueError('HTTP 526'), TimeoutError(), 20)]:
            sleep.reset_mock()
            probe = Mock(side_effect=[first, second])
            with self.assertRaises(type(second)):
                check.with_retries(True, probe)
            sleep.assert_called_once_with(delay)


if __name__ == '__main__':
    unittest.main()
