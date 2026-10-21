# frozen_string_literal: true

require "test_helper"
require "tef2/pdf_recognizer"
require "tef2/pdf_command"

class Tef2PdfCommandTest < ActiveSupport::TestCase
  test "parallel map keeps item order whatever order the workers finish in" do
    results = Tef2::PdfCommand.parallel_map((1..12).to_a, workers: 3) do |item|
      sleep(0.01) if item.odd?
      item * 10
    end

    assert_equal (1..12).map { |item| item * 10 }, results
  end

  test "parallel map runs each item in its own process" do
    pids = Tef2::PdfCommand.parallel_map([ 1, 2 ], workers: 2) { Process.pid }

    assert_equal 2, pids.uniq.length
    assert_not_includes pids, Process.pid
  end

  test "parallel map works while the parent has other threads running" do
    background = Thread.new { sleep 5 }
    results = Tef2::PdfCommand.parallel_map([ 1, 2, 3 ], workers: 2) { |item| item + 1 }

    assert_equal [ 2, 3, 4 ], results
  ensure
    background&.kill
  end

  test "thread map keeps item order and passes the deadline to its threads" do
    seen = Tef2::PdfCommand.within_deadline(30) do
      Tef2::PdfCommand.thread_map((1..9).to_a, workers: 3) { |item, _| [ item * 2, Tef2::PdfCommand.current_deadline[:seconds] ] }
    end

    assert_equal (1..9).map { |item| [ item * 2, 30 ] }, seen
  end

  test "a worker that exits without a result is reported as a recognition error" do
    error = assert_raises(Tef2::PdfRecognizer::Error) do
      Tef2::PdfCommand.parallel_map([ 1, 2 ], workers: 2) { |item| exit!(0) if item == 2; item }
    end

    assert_match(/worker stopped/, error.message)
  end

  test "parallel map raises the first error after the workers finish" do
    error = assert_raises(RuntimeError) do
      Tef2::PdfCommand.parallel_map([ 1, 2, 3 ], workers: 2) do |item|
        raise "page #{item} failed" if item == 2

        item
      end
    end

    assert_equal "page 2 failed", error.message
  end

  test "parallel map passes the caller's deadline to its workers" do
    seen = Tef2::PdfCommand.within_deadline(30) do
      Tef2::PdfCommand.parallel_map([ 1, 2 ], workers: 2) { Tef2::PdfCommand.current_deadline[:seconds] }
    end

    assert_equal [ 30, 30 ], seen
  end

  test "a command that outlives the deadline is killed and reported" do
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    error = assert_raises(Tef2::PdfRecognizer::Error) do
      Tef2::PdfCommand.within_deadline(1) { Tef2::PdfCommand.capture3("sleep", "30") }
    end

    assert_match(/This PDF took too long to read \(over 1 s\)/, error.message)
    assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - started, :<, 10
  end

  test "a command that finishes within the deadline returns its output and status" do
    stdout, stderr, status = Tef2::PdfCommand.within_deadline(10) do
      Tef2::PdfCommand.capture3("sh", "-c", "printf hello; printf oops >&2")
    end

    assert_equal "hello", stdout
    assert_equal "oops", stderr
    assert status.success?
  end

  test "check_deadline raises once the deadline has passed" do
    Tef2::PdfCommand.within_deadline(0.2) do
      Tef2::PdfCommand.check_deadline!
      sleep 0.3
      assert_raises(Tef2::PdfRecognizer::Error) { Tef2::PdfCommand.check_deadline! }
    end
  end

  test "an inner call keeps the deadline of the outer recognition" do
    Tef2::PdfCommand.within_deadline(30) do
      outer = Tef2::PdfCommand.current_deadline
      Tef2::PdfCommand.within_deadline(1) { assert_same outer, Tef2::PdfCommand.current_deadline }
    end
  end

  test "the deadline comes from PLAYTAB_PDF_DEADLINE, defaulting to 100 seconds" do
    with_env("PLAYTAB_PDF_DEADLINE", nil) { assert_equal 100, Tef2::PdfCommand.deadline_seconds }
    with_env("PLAYTAB_PDF_DEADLINE", "45") { assert_equal 45.0, Tef2::PdfCommand.deadline_seconds }
    with_env("PLAYTAB_PDF_DEADLINE", "soon") { assert_equal 100, Tef2::PdfCommand.deadline_seconds }
  end

  test "the thread count comes from PLAYTAB_PDF_THREADS, at most four by default" do
    with_env("PLAYTAB_PDF_THREADS", "2") { assert_equal 2, Tef2::PdfCommand.thread_count }
    with_env("PLAYTAB_PDF_THREADS", nil) { assert_operator Tef2::PdfCommand.thread_count, :<=, 4 }
  end

  private

  def with_env(name, value)
    previous = ENV.fetch(name, nil)
    value.nil? ? ENV.delete(name) : ENV[name] = value
    yield
  ensure
    previous.nil? ? ENV.delete(name) : ENV[name] = previous
  end
end
