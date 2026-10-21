# frozen_string_literal: true

require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfGuitarProDigitsTest < ActiveSupport::TestCase
  test "Guitar Pro symbol codes 0x21 to 0x2A read as the digits 0 to 9" do
    receiver = Tef2::PdfRecognizer::PageReceiver.new

    assert_equal "0123456789", receiver.send(:guitar_pro_digits, "!\"#$%&'()*")
  end

  test "codes outside the digit run and ASCII digits are left alone" do
    receiver = Tef2::PdfRecognizer::PageReceiver.new

    assert_equal "4,PhB", receiver.send(:guitar_pro_digits, "4,PhB")
    assert_equal "1 0", receiver.send(:guitar_pro_digits, "\" !")
  end

  test "the font name gate accepts subset and hyphenated Guitar Pro names" do
    assert_match Tef2::PdfRecognizer::GUITAR_PRO_FONT_NAME, "PMOGVP+Guitar-Pro-5"
    assert_match Tef2::PdfRecognizer::GUITAR_PRO_FONT_NAME, "Guitar Pro 5"
    assert_no_match Tef2::PdfRecognizer::GUITAR_PRO_FONT_NAME, "Tef265"
  end
end
