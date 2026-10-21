# frozen_string_literal: true

require "etc"
require "open3"

module Tef2
  # Runs the external tools the PDF recognizers use (pdftoppm, ImageMagick,
  # Tesseract) under one recognition deadline. Ruby's Timeout cannot stop a
  # child process, so a command that outlives the deadline is killed here and
  # the recognition fails with a message the user can act on.
  module PdfCommand
    DEFAULT_DEADLINE = 100
    THREAD_KEY = :tef2_pdf_deadline

    # The `seconds` value of PLAYTAB_PDF_DEADLINE, or DEFAULT_DEADLINE.
    def self.deadline_seconds
      value = Float(ENV.fetch("PLAYTAB_PDF_DEADLINE", DEFAULT_DEADLINE.to_s), exception: false)
      value&.positive? ? value : DEFAULT_DEADLINE
    end

    # Runs the block with the deadline in force on this thread. A deadline that
    # is already set (an outer recognition) is kept, so nested calls share one.
    def self.within_deadline(seconds = deadline_seconds)
      return yield if Thread.current[THREAD_KEY]

      with_deadline_at(Process.clock_gettime(Process::CLOCK_MONOTONIC) + seconds, seconds) { yield }
    end

    # The deadline in force on this thread, for handing to worker threads.
    def self.current_deadline = Thread.current[THREAD_KEY]

    # Runs the block on this thread under a deadline taken from another thread.
    def self.inherit_deadline(deadline)
      return yield if deadline.nil? || Thread.current[THREAD_KEY]

      Thread.current[THREAD_KEY] = deadline
      begin
        yield
      ensure
        Thread.current[THREAD_KEY] = nil
      end
    end

    # Raises when the deadline has passed. Called between pages and systems, so
    # a slow recognition stops at the next step rather than at the next tool.
    def self.check_deadline!
      deadline = Thread.current[THREAD_KEY]
      return if deadline.nil? || Process.clock_gettime(Process::CLOCK_MONOTONIC) < deadline[:at]

      raise PdfRecognizer::Error, expired_message(deadline[:seconds])
    end

    # Open3.capture3 that kills the command when the deadline passes.
    def self.capture3(*command)
      Open3.popen3(*tesseract_env(command)) do |stdin, stdout, stderr, waiter|
        stdin.close
        out = reader(stdout)
        err = reader(stderr)
        wait_or_kill!(waiter, command, [ out, err ])
        [ out.value, err.value, waiter.value ]
      end
    end

    # Open3.capture2e that kills the command when the deadline passes.
    def self.capture2e(*command)
      Open3.popen2e(*tesseract_env(command)) do |stdin, output, waiter|
        stdin.close
        text = reader(output)
        wait_or_kill!(waiter, command, [ text ])
        [ text.value, waiter.value ]
      end
    end

    # Maps the items on a few threads and returns the results in item order.
    # The block runs with this thread's deadline. The first error is raised
    # after the workers finish, and no new item starts once one has failed.
    def self.parallel_map(items, threads: thread_count)
      deadline = current_deadline
      results = Array.new(items.length)
      queue = Queue.new
      items.each_index { |index| queue << index }
      queue.close
      failure = nil
      workers = Array.new([ threads, items.length ].min) do
        Thread.new do
          inherit_deadline(deadline) do
            while (index = queue.pop)
              next if failure

              begin
                results[index] = yield(items[index], index)
              rescue StandardError => e
                failure ||= e
              end
            end
          end
        end
      end
      workers.each(&:join)
      raise failure if failure

      results
    end

    # PLAYTAB_PDF_THREADS, or up to four threads on a machine with that many cores.
    def self.thread_count
      configured = Integer(ENV.fetch("PLAYTAB_PDF_THREADS", ""), exception: false)
      return configured if configured&.positive?

      [ 4, Etc.nprocessors ].min
    end

    def self.with_deadline_at(at, seconds)
      previous = Thread.current[THREAD_KEY]
      Thread.current[THREAD_KEY] = { at: at, seconds: seconds }
      yield
    ensure
      Thread.current[THREAD_KEY] = previous
    end
    private_class_method :with_deadline_at

    # Pages are read in parallel, so each Tesseract process stays on one
    # thread instead of starting its own pool of OpenMP threads.
    TESSERACT_ENV = { "OMP_THREAD_LIMIT" => "1" }.freeze

    def self.tesseract_env(command)
      command.first == "tesseract" ? [ TESSERACT_ENV, *command ] : command
    end
    private_class_method :tesseract_env

    # A pipe reader. A killed command's pipe can stay open in a process it
    # started, so the reader is stopped quietly when the deadline passes.
    def self.reader(stream)
      Thread.new { stream.read }.tap { |thread| thread.report_on_exception = false }
    end
    private_class_method :reader

    def self.wait_or_kill!(waiter, command, readers)
      deadline = Thread.current[THREAD_KEY]
      limit = deadline && [ deadline[:at] - Process.clock_gettime(Process::CLOCK_MONOTONIC), 0 ].max
      return if waiter.join(limit)

      begin
        Process.kill("KILL", waiter.pid)
      rescue Errno::ESRCH
        nil # the command exited just before the deadline check
      end
      waiter.join
      readers.each { |thread| thread.kill unless thread.join(1) }
      raise PdfRecognizer::Error, expired_message(deadline[:seconds])
    end
    private_class_method :wait_or_kill!

    def self.expired_message(seconds)
      "This PDF took too long to read (over #{seconds.round} s). Try a smaller or clearer file."
    end
    private_class_method :expired_message
  end
end
