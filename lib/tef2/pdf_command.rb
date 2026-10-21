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

    def self.current_deadline = Thread.current[THREAD_KEY]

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

    # Maps the items in forked child processes, a few at a time, and returns
    # the results in item order. Ruby threads cannot overlap the pure-Ruby
    # pixel loops (they share the GVL), so pages run in separate processes.
    # Each child sends back a Marshal dump of [:ok, value] or [:error, [class,
    # message]] over a pipe. The first error is raised after the running
    # children are stopped, and no new item starts once one has failed.
    def self.parallel_map(items, workers: thread_count, &block)
      return items.each_with_index.map { |item, index| block.call(item, index) } if workers <= 1

      results = Array.new(items.length)
      pending = items.each_index.to_a
      running = []
      failure = nil
      begin
        until pending.empty? && running.empty?
          while failure.nil? && running.length < workers && (index = pending.shift)
            running << start_child(items, index, &block)
          end
          break if running.empty?

          child = running.shift
          status, payload = read_child(child)
          if status == :ok
            results[child[:index]] = payload
          else
            failure ||= build_error(payload)
          end
        end
      ensure
        running.each { |child| stop_child(child) }
      end
      raise failure if failure

      results
    end

    def self.start_child(items, index, &block)
      reader, writer = IO.pipe
      pid = Process.fork do
        reader.close
        # libvips' thread pool does not survive fork; run its work in this process.
        Vips.concurrency_set(1)
        message = begin
          [ :ok, block.call(items[index], index) ]
        rescue Exception => e # rubocop:disable Lint/RescueException
          [ :error, [ e.class.name, e.message ] ]
        end
        writer.binmode
        writer.write(Marshal.dump(message))
        writer.close
        exit!(0)
      end
      writer.close
      { index: index, pid: pid, reader: reader }
    end
    private_class_method :start_child

    # Reads one child's whole message and reaps the child. Waits no longer than
    # the deadline; a child still running then is killed.
    def self.read_child(child)
      data = +"".b
      loop do
        unless child[:reader].wait_readable(remaining_seconds)
          stop_child(child)
          raise PdfRecognizer::Error, expired_message(Thread.current[THREAD_KEY]&.fetch(:seconds))
        end

        chunk = child[:reader].read_nonblock(65_536, exception: false)
        break if chunk.nil?

        data << chunk unless chunk == :wait_readable
      end
      child[:reader].close
      Process.waitpid(child[:pid])
      raise PdfRecognizer::Error, "A PDF page could not be read (its worker stopped)." if data.empty?

      Marshal.load(data) # rubocop:disable Security/MarshalLoad -- written by our own child process
    end
    private_class_method :read_child

    # Kills a child that is still running and reaps it.
    def self.stop_child(child)
      Process.kill("KILL", child[:pid])
      Process.waitpid(child[:pid])
    rescue Errno::ESRCH, Errno::ECHILD
      nil # already finished and reaped
    ensure
      child[:reader].close unless child[:reader].closed?
    end
    private_class_method :stop_child

    def self.remaining_seconds
      deadline = Thread.current[THREAD_KEY]
      deadline && [ deadline[:at] - Process.clock_gettime(Process::CLOCK_MONOTONIC), 0 ].max
    end
    private_class_method :remaining_seconds

    # Rebuilds a child's error as the same class when it is a StandardError we
    # know, so PdfRecognizer::Error keeps its user-facing message.
    def self.build_error((class_name, message))
      klass = begin
        Object.const_get(class_name)
      rescue NameError
        RuntimeError
      end
      klass = RuntimeError unless klass.is_a?(Class) && klass <= StandardError
      klass.new(message)
    end
    private_class_method :build_error

    # Runs the block on a thread while this one keeps working, for a Tesseract
    # read that waits on its own process. The thread keeps this thread's
    # deadline; its value (or error) comes from Thread#value.
    def self.background(&block)
      deadline = Thread.current[THREAD_KEY]
      Thread.new do
        Thread.current.report_on_exception = false
        Thread.current[THREAD_KEY] = deadline
        block.call
      end
    end

    # Maps the items on a few threads, for work that mostly waits on a
    # Tesseract process rather than running Ruby. Results keep item order, and
    # each thread keeps this thread's deadline. Errors are raised on join.
    def self.thread_map(items, workers:)
      deadline = Thread.current[THREAD_KEY]
      queue = Queue.new
      items.each_index { |index| queue << index }
      queue.close
      threads = Array.new([ workers, items.length ].min) do
        Thread.new do
          Thread.current.report_on_exception = false
          Thread.current[THREAD_KEY] = deadline
          collected = []
          while (index = queue.pop)
            collected << [ index, yield(items[index], index) ]
          end
          collected
        end
      end
      results = Array.new(items.length)
      threads.flat_map(&:value).each { |index, value| results[index] = value }
      results
    end

    # PLAYTAB_PDF_THREADS, or up to four worker processes on a machine with that many cores.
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
